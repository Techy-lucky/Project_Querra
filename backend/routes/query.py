import re
import time
from typing import Any, List, Optional

import pymysql
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from database.connection import get_db_connection
from routes.auth import get_current_user
from routes.tables import (
    fetch_owned_table_and_columns,
    qualify_table_ref,
    serialize_value,
)
from utils.ai_helper import ask_gemini_direct, ask_gemini_general, generate_mysql_query

router = APIRouter(prefix="/api/query", tags=["Query"])

MAX_SQL_RESULT_ROWS = 10000

FORBIDDEN_SQL_KEYWORDS = (
    "insert",
    "update",
    "delete",
    "drop",
    "alter",
    "truncate",
    "create",
    "replace",
    "grant",
    "revoke",
    "call",
    "execute",
    "prepare",
    "deallocate",
    "handler",
    "show",
    "describe",
    "explain",
    "use",
    "set",
    "do",
    "load_file",
    "outfile",
    "dumpfile",
    "sleep",
    "benchmark",
    "information_schema",
    "performance_schema",
    "mysql",
    "sys",
    "lock",
    "unlock",
    "join",
    "union",
    "into",
)

CLAUSE_KEYWORDS = {
    "where",
    "group",
    "having",
    "order",
    "limit",
    "offset",
    "except",
    "intersect",
    "on",
    "using",
    "set",
}


class DirectQueryRequest(BaseModel):
    table_label: str = Field(default="Sheet1", max_length=120)
    headers: List[str]
    rows: List[List[Any]]
    question: str = Field(min_length=1, max_length=500)


class GeneralQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class SqlQueryRequest(BaseModel):
    table_id: int
    question: str = Field(min_length=1, max_length=500)


def validate_readonly_sql(raw_sql: str, allowed_db: str, allowed_table: str) -> str:
    """Allow only a single read-only SELECT query targeting allowed_db.allowed_table."""
    sql = (raw_sql or "").strip()
    if sql.endswith(";"):
        sql = sql[:-1].strip()

    if not sql:
        raise ValueError("Generated SQL query was empty.")

    if ";" in sql:
        raise ValueError("Blocked: multiple SQL statements are not allowed.")

    if "--" in sql or "/*" in sql or "*/" in sql or "#" in sql:
        raise ValueError("Blocked: SQL comments are not allowed.")

    no_strings = re.sub(r"'(?:''|\\.|[^'\\])*'", "''", sql)
    no_strings_or_idents = re.sub(r"`[^`]*`", "``", no_strings)

    if not re.match(r"^\s*select\b", no_strings, re.IGNORECASE):
        raise ValueError("Blocked: only read-only SELECT queries are allowed.")

    for kw in FORBIDDEN_SQL_KEYWORDS:
        if re.search(rf"\b{kw}\b", no_strings_or_idents, re.IGNORECASE):
            raise ValueError(f'Blocked unsafe SQL keyword "{kw.upper()}".')

    if re.search(r"\bfor\s+update\b", no_strings, re.IGNORECASE):
        raise ValueError("Blocked: FOR UPDATE is not allowed.")

    scan_text = re.sub(
        r"\b(?:extract|trim|substring)\s*\([^()]*\)",
        " ",
        no_strings,
        flags=re.IGNORECASE,
    )

    from_matches = list(
        re.finditer(
            r"\bfrom\s+((?:`?[a-zA-Z0-9_-]+`?\s*\.\s*)?`?[a-zA-Z0-9_-]+`?)",
            scan_text,
            re.IGNORECASE,
        )
    )
    if not from_matches:
        raise ValueError("Blocked: query must read from the selected saved table.")

    expected_fqn = f"{allowed_db}.{allowed_table}".lower()
    expected_bare = allowed_table.lower()

    for match in from_matches:
        ref = re.sub(r"[`\s]+", "", match.group(1)).lower()
        if ref not in (expected_fqn, expected_bare):
            raise ValueError(
                "Blocked: query attempted to access an unauthorized database or table."
            )

        tail = scan_text[match.end() :]
        if re.match(r"^\s*,", tail):
            raise ValueError("Blocked: cross-table comma joins are not allowed.")

        alias_match = re.match(
            r"^\s+(?:as\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*,",
            tail,
            re.IGNORECASE,
        )
        if alias_match and alias_match.group(1).lower() not in CLAUSE_KEYWORDS:
            raise ValueError("Blocked: cross-table comma joins are not allowed.")

    return sql + ";"


def log_query_history(
    user_id: int,
    target_name: str,
    mode: str,
    prompt_text: str,
    generated_sql: Optional[str],
    row_count: int,
    execution_ms: int,
    status: str,
    error_message: Optional[str] = None,
    table_id: Optional[int] = None,
) -> None:
    """Save query metadata in querra_db.query_history and bump users.queries_count on success."""
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO query_history
                (user_id, table_id, target_name, mode, prompt_text, generated_sql,
                 row_count, execution_ms, status, error_message)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                user_id,
                table_id,
                target_name[:120],
                mode,
                prompt_text,
                generated_sql,
                row_count,
                execution_ms,
                status,
                error_message[:1000] if error_message else None,
            ),
        )
        if status == "success":
            cursor.execute(
                """
                UPDATE users
                SET queries_count = queries_count + 1
                WHERE user_id = %s
                """,
                (user_id,),
            )
        connection.commit()
    except Exception as log_err:
        if connection is not None and connection.open:
            connection.rollback()
        print(f"[query_history] Could not log query: {log_err}")
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.post("/direct")
def run_direct_query(
    payload: DirectQueryRequest,
    current_user: dict = Depends(get_current_user),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question.")

    if not payload.headers or not payload.rows:
        raise HTTPException(
            status_code=400,
            detail="Upload or paste spreadsheet data before running a query.",
        )

    table_label = payload.table_label.strip() or "Sheet1"
    user_id = current_user["user_id"]
    started = time.perf_counter()

    try:
        ai_result = ask_gemini_direct(
            table_label=table_label,
            headers=payload.headers,
            rows=payload.rows,
            question=question,
        )
    except ValueError as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        log_query_history(
            user_id=user_id,
            target_name=table_label,
            mode="direct_ai",
            prompt_text=question,
            generated_sql=None,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=str(exc),
        )
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        log_query_history(
            user_id=user_id,
            target_name=table_label,
            mode="direct_ai",
            prompt_text=question,
            generated_sql=None,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=str(exc),
        )
        raise HTTPException(status_code=500, detail=str(exc))
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        err_text = str(exc)
        if "429" in err_text or "RESOURCE_EXHAUSTED" in err_text:
            detail = "Gemini free-tier rate limit reached. Wait about a minute and try again."
            status_code = 429
        else:
            detail = f"AI query failed: {err_text}"
            status_code = 502

        log_query_history(
            user_id=user_id,
            target_name=table_label,
            mode="direct_ai",
            prompt_text=question,
            generated_sql=None,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=detail,
        )
        raise HTTPException(status_code=status_code, detail=detail)

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    resp_type = ai_result["response_type"]
    db_mode = "sql_only" if resp_type == "sql_only" else "direct_ai"
    sql_hint = ai_result["sql_hint"]
    logged_sql = sql_hint if sql_hint else None
    row_count = len(ai_result["rows"])

    log_query_history(
        user_id=user_id,
        target_name=table_label,
        mode=db_mode,
        prompt_text=question,
        generated_sql=logged_sql,
        row_count=row_count,
        execution_ms=elapsed_ms,
        status="success",
    )

    return {
        "response_type": resp_type,
        "summary": ai_result["summary"],
        "columns": ai_result["columns"],
        "rows": ai_result["rows"],
        "row_count": row_count,
        "sql_hint": sql_hint,
        "execution_ms": elapsed_ms,
        "source_mode": db_mode,
    }


@router.post("/general")
def run_general_ai_query(
    payload: GeneralQueryRequest,
    current_user: dict = Depends(get_current_user),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question.")

    user_id = current_user["user_id"]
    started = time.perf_counter()

    try:
        ai_result = ask_gemini_general(question=question)
    except RuntimeError as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        log_query_history(
            user_id=user_id,
            target_name="General_AI",
            mode="direct_ai",
            prompt_text=question,
            generated_sql=None,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=str(exc),
        )
        raise HTTPException(status_code=500, detail=str(exc))
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        err_text = str(exc)
        if "429" in err_text or "RESOURCE_EXHAUSTED" in err_text:
            detail = "Gemini free-tier rate limit reached. Wait about a minute and try again."
            status_code = 429
        else:
            detail = f"AI request failed: {err_text}"
            status_code = 502

        log_query_history(
            user_id=user_id,
            target_name="General_AI",
            mode="direct_ai",
            prompt_text=question,
            generated_sql=None,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=detail,
        )
        raise HTTPException(status_code=status_code, detail=detail)

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    resp_type = ai_result["response_type"]
    db_mode = "sql_only" if resp_type == "sql_only" else "direct_ai"
    sql_hint = ai_result["sql_hint"]

    log_query_history(
        user_id=user_id,
        target_name="General_AI",
        mode=db_mode,
        prompt_text=question,
        generated_sql=sql_hint or None,
        row_count=0,
        execution_ms=elapsed_ms,
        status="success",
    )

    return {
        "response_type": resp_type,
        "summary": ai_result["summary"],
        "columns": [],
        "rows": [],
        "row_count": 0,
        "sql_hint": sql_hint,
        "execution_ms": elapsed_ms,
        "source_mode": "general_ai",
    }


@router.post("/sql")
def run_mysql_text_to_sql(
    payload: SqlQueryRequest,
    current_user: dict = Depends(get_current_user),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question.")

    user_id = current_user["user_id"]
    started = time.perf_counter()
    connection = None
    dict_cursor = None
    tuple_cursor = None
    table = None
    generated_sql = None

    try:
        connection = get_db_connection()
        dict_cursor = connection.cursor()
        table, columns = fetch_owned_table_and_columns(
            dict_cursor, payload.table_id, user_id
        )
        fqn_sql, _, allowed_db, allowed_tbl = qualify_table_ref(
            table["mysql_table_name"]
        )
        sample_values = {column["column_name"]: [] for column in columns}
        dict_cursor.execute(f"SELECT * FROM {fqn_sql} LIMIT 3")
        for sample_row in dict_cursor.fetchall():
            for column in columns:
                column_name = column["column_name"]
                value = sample_row.get(column_name)
                if value is None:
                    continue

                sample = str(value).strip()[:40]
                samples = sample_values[column_name]
                if sample and sample not in samples and len(samples) < 2:
                    samples.append(sample)

        raw_sql = generate_mysql_query(
            mysql_db_name=allowed_db,
            mysql_table_name=allowed_tbl,
            display_table_name=table["table_name"],
            columns=columns,
            question=question,
            sample_values=sample_values,
        )
        safe_sql = validate_readonly_sql(raw_sql, allowed_db, allowed_tbl)
        generated_sql = safe_sql

        connection.select_db(allowed_db)
        tuple_cursor = connection.cursor(pymysql.cursors.Cursor)
        tuple_cursor.execute(safe_sql)
        result_cols = [desc[0] for desc in (tuple_cursor.description or [])]
        fetched = tuple_cursor.fetchmany(MAX_SQL_RESULT_ROWS + 1)

        truncated = len(fetched) > MAX_SQL_RESULT_ROWS
        if truncated:
            fetched = fetched[:MAX_SQL_RESULT_ROWS]

        rows = [[serialize_value(v) for v in r] for r in fetched]
        elapsed_ms = int((time.perf_counter() - started) * 1000)

        log_query_history(
            user_id=user_id,
            table_id=table["table_id"],
            target_name=table["table_name"],
            mode="mysql",
            prompt_text=question,
            generated_sql=safe_sql,
            row_count=len(rows),
            execution_ms=elapsed_ms,
            status="success",
        )

        return {
            "response_type": "mysql_result",
            "target_name": table["table_name"],
            "sql_query": safe_sql,
            "columns": result_cols,
            "rows": rows,
            "row_count": len(rows),
            "truncated": truncated,
            "execution_ms": elapsed_ms,
            "source_mode": "mysql",
        }
    except HTTPException:
        raise
    except ValueError as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        log_query_history(
            user_id=user_id,
            table_id=table["table_id"] if table else None,
            target_name=table["table_name"] if table else f"table_{payload.table_id}",
            mode="mysql",
            prompt_text=question,
            generated_sql=generated_sql,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=str(exc),
        )
        raise HTTPException(status_code=400, detail=str(exc))
    except pymysql.Error as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        detail = f"MySQL query error: {exc}"
        log_query_history(
            user_id=user_id,
            table_id=table["table_id"] if table else None,
            target_name=table["table_name"] if table else f"table_{payload.table_id}",
            mode="mysql",
            prompt_text=question,
            generated_sql=generated_sql,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=detail,
        )
        raise HTTPException(status_code=400, detail=detail)
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        err_text = str(exc)
        if "429" in err_text or "RESOURCE_EXHAUSTED" in err_text:
            detail = "Gemini free-tier rate limit reached. Wait about a minute and try again."
            status_code = 429
        else:
            detail = f"Text-to-SQL failed: {err_text}"
            status_code = 502

        log_query_history(
            user_id=user_id,
            table_id=table["table_id"] if table else None,
            target_name=table["table_name"] if table else f"table_{payload.table_id}",
            mode="mysql",
            prompt_text=question,
            generated_sql=generated_sql,
            row_count=0,
            execution_ms=elapsed_ms,
            status="error",
            error_message=detail,
        )
        raise HTTPException(status_code=status_code, detail=detail)
    finally:
        if tuple_cursor is not None:
            tuple_cursor.close()
        if dict_cursor is not None:
            dict_cursor.close()
        if connection is not None and connection.open:
            connection.close()


# Ready for User Dashboard (not rendered in Workspace)
@router.get("/history")
def get_query_history(
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT history_id, table_id, target_name, mode, prompt_text,
                   generated_sql, row_count, execution_ms, status, error_message, created_at
            FROM query_history
            WHERE user_id = %s
            ORDER BY history_id DESC
            """,
            (current_user["user_id"],),
        )
        rows = cursor.fetchall()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    return {
        "history": [
            {
                "history_id": r["history_id"],
                "table_id": r["table_id"],
                "target_name": r["target_name"],
                "mode": r["mode"],
                "prompt_text": r["prompt_text"],
                "generated_sql": r["generated_sql"],
                "row_count": int(r["row_count"] or 0),
                "execution_ms": int(r["execution_ms"] or 0),
                "status": r["status"],
                "error_message": r["error_message"],
                "created_at": r["created_at"].isoformat() if r["created_at"] else None,
            }
            for r in rows
        ]
    }


@router.post("/history/{history_id}/rerun")
def rerun_saved_query(
    history_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    started = time.perf_counter()
    connection = None
    dict_cursor = None
    tuple_cursor = None

    try:
        connection = get_db_connection()
        dict_cursor = connection.cursor()
        dict_cursor.execute(
            """
            SELECT history_id, table_id, target_name, mode, prompt_text, generated_sql
            FROM query_history
            WHERE history_id = %s AND user_id = %s
            LIMIT 1
            """,
            (history_id, user_id),
        )
        history = dict_cursor.fetchone()
        if not history:
            raise HTTPException(
                status_code=404, detail="Query history entry not found."
            )

        if history["mode"] != "mysql" or not history["generated_sql"]:
            raise HTTPException(
                status_code=400, detail="Only saved MySQL queries can be re-run."
            )

        if history["table_id"] is None:
            raise HTTPException(
                status_code=404,
                detail="The saved table for this query was deleted.",
            )

        table, _ = fetch_owned_table_and_columns(
            dict_cursor, history["table_id"], user_id
        )
        _, _, allowed_db, allowed_tbl = qualify_table_ref(table["mysql_table_name"])
        safe_sql = validate_readonly_sql(
            history["generated_sql"], allowed_db, allowed_tbl
        )

        connection.select_db(allowed_db)
        tuple_cursor = connection.cursor(pymysql.cursors.Cursor)
        tuple_cursor.execute(safe_sql)
        result_cols = [desc[0] for desc in (tuple_cursor.description or [])]
        fetched = tuple_cursor.fetchmany(MAX_SQL_RESULT_ROWS + 1)

        truncated = len(fetched) > MAX_SQL_RESULT_ROWS
        if truncated:
            fetched = fetched[:MAX_SQL_RESULT_ROWS]

        rows = [[serialize_value(v) for v in r] for r in fetched]
        elapsed_ms = int((time.perf_counter() - started) * 1000)

        return {
            "response_type": "mysql_result",
            "prompt_text": history["prompt_text"],
            "target_name": table["table_name"],
            "sql_query": safe_sql,
            "columns": result_cols,
            "rows": rows,
            "row_count": len(rows),
            "truncated": truncated,
            "execution_ms": elapsed_ms,
            "source_mode": "mysql_rerun",
        }
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except pymysql.Error as exc:
        raise HTTPException(status_code=400, detail=f"MySQL query error: {exc}")
    finally:
        if tuple_cursor is not None:
            tuple_cursor.close()
        if dict_cursor is not None:
            dict_cursor.close()
        if connection is not None and connection.open:
            connection.close()
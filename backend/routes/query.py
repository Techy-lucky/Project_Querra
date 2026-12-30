import time
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from database.connection import get_db_connection
from routes.auth import get_current_user
from utils.ai_helper import ask_gemini_direct

router = APIRouter(prefix="/api/query", tags=["Query"])


class DirectQueryRequest(BaseModel):
    table_label: str = Field(default="Sheet1", max_length=120)
    headers: List[str]
    rows: List[List[Any]]
    question: str = Field(min_length=1, max_length=500)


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
    """Save query metadata in query_history and bump users.queries_count on success."""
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
    is_sql_only = ai_result["response_type"] == "sql_only"
    mode = "sql_only" if is_sql_only else "direct_ai"
    generated_sql = ai_result["sql_hint"] if is_sql_only else None
    row_count = len(ai_result["rows"])

    log_query_history(
        user_id=user_id,
        target_name=table_label,
        mode=mode,
        prompt_text=question,
        generated_sql=generated_sql,
        row_count=row_count,
        execution_ms=elapsed_ms,
        status="success",
    )

    return {
        "response_type": ai_result["response_type"],
        "summary": ai_result["summary"],
        "columns": ai_result["columns"],
        "rows": ai_result["rows"],
        "row_count": row_count,
        "sql_hint": ai_result["sql_hint"],
        "execution_ms": elapsed_ms,
        "source_mode": mode,
    }
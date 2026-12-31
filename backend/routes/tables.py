import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Literal, Tuple

import pymysql
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from database.connection import (
    ensure_user_mysql_db,
    get_db_connection,
    get_main_db_name,
)
from routes.auth import get_current_user

router = APIRouter(prefix="/api/tables", tags=["Tables"])

MAX_SAVE_ROWS = 50000
INSERT_BATCH_SIZE = 500

ALLOWED_TYPES: Dict[str, str] = {
    "INT": "INT",
    "BIGINT": "BIGINT",
    "DECIMAL(12,2)": "DECIMAL(12,2)",
    "VARCHAR(255)": "VARCHAR(255)",
    "TEXT": "TEXT",
    "DATE": "DATE",
    "DATETIME": "DATETIME",
    "BOOLEAN": "TINYINT(1)",
}

SAFE_IDENT_PATTERN = re.compile(r"^[a-z0-9_]+$")

DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d.%m.%Y")
DATETIME_FORMATS = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M",
    "%d-%m-%Y %H:%M:%S",
    "%d-%m-%Y %H:%M",
    "%d/%m/%Y %H:%M:%S",
    "%d/%m/%Y %H:%M",
)


class RenameDatabaseRequest(BaseModel):
    db_name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=255)


class ColumnDef(BaseModel):
    column_name: str = Field(min_length=1, max_length=100)
    data_type: str = Field(default="VARCHAR(255)")
    is_nullable: bool = True


class SaveTableRequest(BaseModel):
    table_name: str = Field(min_length=1, max_length=100)
    source_type: Literal["upload", "paste", "manual"] = "upload"
    columns: List[ColumnDef]
    rows: List[List[Any]]


class RowPayload(BaseModel):
    values: Dict[str, Any]


def clean_identifier(raw: str, fallback: str, max_len: int = 55) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", (raw or "").strip().lower()).strip("_")
    if not cleaned:
        cleaned = fallback
    if cleaned[0].isdigit():
        cleaned = f"{fallback}_{cleaned}"
    cleaned = cleaned[:max_len].strip("_")
    return cleaned or fallback


def qualify_table_ref(mysql_table_name: str) -> Tuple[str, str, str, str]:
    """Return (sql_fqn, plain_fqn, db_name, table_only) for both new db.table and legacy names."""
    raw = (mysql_table_name or "").strip()
    if "." in raw:
        parts = raw.split(".", 1)
        db_part, tbl_part = parts[0].strip(), parts[1].strip()
    else:
        db_part, tbl_part = get_main_db_name(), raw

    if not SAFE_IDENT_PATTERN.match(db_part) or not SAFE_IDENT_PATTERN.match(tbl_part):
        raise HTTPException(
            status_code=500, detail="Invalid internal table identifier."
        )

    return f"`{db_part}`.`{tbl_part}`", f"{db_part}.{tbl_part}", db_part, tbl_part


def prepare_columns(columns: List[ColumnDef]) -> List[Dict[str, Any]]:
    if not columns:
        raise HTTPException(status_code=400, detail="Add at least one column.")
    if len(columns) > 100:
        raise HTTPException(
            status_code=400, detail="Maximum 100 columns allowed per table."
        )

    prepared: List[Dict[str, Any]] = []
    seen = set()

    for idx, col in enumerate(columns):
        raw_type = (col.data_type or "").strip().upper()
        if raw_type not in ALLOWED_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f'Unsupported data type "{col.data_type}" for column "{col.column_name}".',
            )

        base_name = clean_identifier(col.column_name, f"col_{idx + 1}", max_len=55)
        if base_name == "_querra_id":
            base_name = "user_querra_id"

        final_name = base_name
        counter = 2
        while final_name in seen:
            suffix = f"_{counter}"
            final_name = f"{base_name[:64 - len(suffix)]}{suffix}"
            counter += 1

        seen.add(final_name)
        prepared.append(
            {
                "column_name": final_name,
                "data_type": raw_type,
                "sql_type": ALLOWED_TYPES[raw_type],
                "is_nullable": 1 if col.is_nullable else 0,
                "column_order": idx,
            }
        )

    return prepared


def coerce_value(
    raw: Any,
    col_type: str,
    is_nullable: bool,
    row_label: str,
    col_name: str,
) -> Any:
    """Validate and convert a cell value to match its MySQL column type."""
    if raw is None or str(raw).strip() == "":
        if is_nullable:
            return None
        if col_type in ("VARCHAR(255)", "TEXT"):
            return ""
        raise ValueError(f'{row_label}, column "{col_name}": value cannot be empty.')

    text = str(raw).strip()

    if col_type in ("INT", "BIGINT"):
        cleaned = text.replace(",", "")
        try:
            dec = Decimal(cleaned)
        except InvalidOperation:
            raise ValueError(
                f'{row_label}, column "{col_name}": "{text}" is not a valid integer.'
            )
        if dec != dec.to_integral_value():
            raise ValueError(
                f'{row_label}, column "{col_name}": "{text}" has decimals. Use DECIMAL(12,2) instead.'
            )
        val = int(dec)
        if col_type == "INT" and (val < -2147483648 or val > 2147483647):
            raise ValueError(
                f'{row_label}, column "{col_name}": {val} exceeds INT range. Use BIGINT instead.'
            )
        if col_type == "BIGINT" and (
            val < -9223372036854775808 or val > 9223372036854775807
        ):
            raise ValueError(
                f'{row_label}, column "{col_name}": {val} exceeds BIGINT range.'
            )
        return val

    if col_type == "DECIMAL(12,2)":
        cleaned = text.replace(",", "")
        try:
            dec = Decimal(cleaned)
        except InvalidOperation:
            raise ValueError(
                f'{row_label}, column "{col_name}": "{text}" is not a valid number.'
            )
        if not dec.is_finite() or abs(dec) >= Decimal("10000000000"):
            raise ValueError(
                f'{row_label}, column "{col_name}": "{text}" exceeds DECIMAL(12,2) range.'
            )
        return dec.quantize(Decimal("0.01"))

    if col_type == "VARCHAR(255)":
        if len(text) > 255:
            raise ValueError(
                f'{row_label}, column "{col_name}": text exceeds 255 characters. Change column type to TEXT.'
            )
        return text

    if col_type == "TEXT":
        return text

    if col_type == "DATE":
        for fmt in DATE_FORMATS:
            try:
                return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
        raise ValueError(
            f'{row_label}, column "{col_name}": "{text}" is not a recognised date (use YYYY-MM-DD or DD-MM-YYYY).'
        )

    if col_type == "DATETIME":
        for fmt in DATETIME_FORMATS:
            try:
                return datetime.strptime(text, fmt).strftime("%Y-%m-%d %H:%M:%S")
            except ValueError:
                continue
        raise ValueError(
            f'{row_label}, column "{col_name}": "{text}" is not a recognised date-time.'
        )

    if col_type == "BOOLEAN":
        lowered = text.lower()
        if lowered in ("1", "true", "yes", "y"):
            return 1
        if lowered in ("0", "false", "no", "n"):
            return 0
        raise ValueError(
            f'{row_label}, column "{col_name}": "{text}" is not a valid boolean (use true/false, yes/no, or 1/0).'
        )

    return text


def serialize_value(val: Any) -> Any:
    if isinstance(val, Decimal):
        return float(val)
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, bytes):
        return val.decode("utf-8", errors="replace")
    return val


def fetch_owned_table_and_columns(cursor, table_id: int, user_id: int) -> tuple:
    cursor.execute(
        """
        SELECT t.table_id, t.db_id, d.db_name, t.table_name, t.mysql_table_name,
               t.source_type, t.row_count, t.created_at
        FROM user_tables t
        INNER JOIN user_databases d ON d.db_id = t.db_id
        WHERE t.table_id = %s AND t.user_id = %s
        LIMIT 1
        """,
        (table_id, user_id),
    )
    table = cursor.fetchone()
    if not table:
        raise HTTPException(status_code=404, detail="Saved table not found.")

    # Validate identifier format early
    qualify_table_ref(table["mysql_table_name"])

    cursor.execute(
        """
        SELECT column_id, column_name, data_type, is_nullable, column_order
        FROM table_columns
        WHERE table_id = %s
        ORDER BY column_order ASC, column_id ASC
        """,
        (table_id,),
    )
    columns = cursor.fetchall()
    return table, columns


@router.get("/database")
def get_user_database(current_user: dict = Depends(get_current_user)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        db_info = ensure_user_mysql_db(
            cursor, current_user["user_id"], current_user["username"]
        )
        connection.commit()

        cursor.execute(
            """
            SELECT COUNT(*) AS table_count, COALESCE(SUM(row_count), 0) AS total_rows
            FROM user_tables
            WHERE user_id = %s AND db_id = %s
            """,
            (current_user["user_id"], db_info["db_id"]),
        )
        stats = cursor.fetchone() or {"table_count": 0, "total_rows": 0}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    return {
        "database": {
            "db_id": db_info["db_id"],
            "db_name": db_info["db_name"],
            "mysql_db_name": db_info["mysql_db_name"],
            "description": db_info["description"] or "",
            "table_count": int(stats["table_count"] or 0),
            "total_rows": int(stats["total_rows"] or 0),
            "created_at": (
                db_info["created_at"].isoformat() if db_info.get("created_at") else None
            ),
        }
    }


@router.put("/database")
def rename_user_database_label(
    payload: RenameDatabaseRequest,
    current_user: dict = Depends(get_current_user),
):
    """Rename the display label in user_databases (physical MySQL DB name stays linked safely)."""
    db_name = payload.db_name.strip()
    description = payload.description.strip()
    if not db_name:
        raise HTTPException(status_code=400, detail="Database label cannot be empty.")

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        db_info = ensure_user_mysql_db(
            cursor, current_user["user_id"], current_user["username"]
        )
        cursor.execute(
            """
            UPDATE user_databases
            SET db_name = %s, description = %s
            WHERE db_id = %s AND user_id = %s
            """,
            (db_name, description, db_info["db_id"], current_user["user_id"]),
        )
        connection.commit()
    except pymysql.err.IntegrityError:
        if connection is not None and connection.open:
            connection.rollback()
        raise HTTPException(
            status_code=409,
            detail=f'A database label named "{db_name}" already exists.',
        )
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    return {
        "message": f'Database display label updated to "{db_name}".',
        "database": {
            "db_id": db_info["db_id"],
            "db_name": db_name,
            "mysql_db_name": db_info["mysql_db_name"],
            "description": description,
        },
    }


@router.get("")
def list_tables(current_user: dict = Depends(get_current_user)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        db_info = ensure_user_mysql_db(
            cursor, current_user["user_id"], current_user["username"]
        )
        connection.commit()

        cursor.execute(
            """
            SELECT t.table_id, t.db_id, d.db_name, t.table_name, t.mysql_table_name,
                   t.source_type, t.row_count, t.created_at
            FROM user_tables t
            INNER JOIN user_databases d ON d.db_id = t.db_id
            WHERE t.user_id = %s
            ORDER BY t.created_at DESC, t.table_id DESC
            """,
            (current_user["user_id"],),
        )
        tables = cursor.fetchall()

        columns_by_table: Dict[int, List[Dict[str, Any]]] = {}
        if tables:
            ids = [t["table_id"] for t in tables]
            placeholders = ", ".join(["%s"] * len(ids))
            cursor.execute(
                f"""
                SELECT table_id, column_name, data_type, is_nullable, column_order
                FROM table_columns
                WHERE table_id IN ({placeholders})
                ORDER BY table_id ASC, column_order ASC, column_id ASC
                """,
                tuple(ids),
            )
            for col in cursor.fetchall():
                columns_by_table.setdefault(col["table_id"], []).append(
                    {
                        "column_name": col["column_name"],
                        "data_type": col["data_type"],
                        "is_nullable": bool(col["is_nullable"]),
                        "column_order": col["column_order"],
                    }
                )
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    serialized = []
    for t in tables:
        _, plain_fqn, db_part, tbl_part = qualify_table_ref(t["mysql_table_name"])
        serialized.append(
            {
                "table_id": t["table_id"],
                "db_id": t["db_id"],
                "db_name": db_part,
                "db_label": t["db_name"],
                "table_name": t["table_name"],
                "mysql_table_name": tbl_part,
                "mysql_fqn": plain_fqn,
                "source_type": t["source_type"],
                "row_count": int(t["row_count"] or 0),
                "created_at": t["created_at"].isoformat() if t["created_at"] else None,
                "columns": columns_by_table.get(t["table_id"], []),
            }
        )

    return {
        "mysql_db_name": db_info["mysql_db_name"],
        "tables": serialized,
    }


@router.post("/save", status_code=status.HTTP_201_CREATED)
def save_table(
    payload: SaveTableRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["user_id"]
    table_name = payload.table_name.strip()
    if not table_name:
        raise HTTPException(status_code=400, detail="Table name is required.")

    if len(payload.rows) > MAX_SAVE_ROWS:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_SAVE_ROWS:,} rows can be saved in one upload.",
        )

    prepared_cols = prepare_columns(payload.columns)

    # Validate and convert every row BEFORE creating the physical MySQL table
    converted_rows: List[tuple] = []
    try:
        for r_idx, raw_row in enumerate(payload.rows):
            row_values = []
            for c_idx, col in enumerate(prepared_cols):
                raw_val = raw_row[c_idx] if c_idx < len(raw_row) else ""
                row_values.append(
                    coerce_value(
                        raw_val,
                        col["data_type"],
                        bool(col["is_nullable"]),
                        f"Row {r_idx + 1}",
                        col["column_name"],
                    )
                )
            converted_rows.append(tuple(row_values))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    connection = None
    cursor = None
    created_physical = False
    fqn_sql = ""

    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        db_info = ensure_user_mysql_db(cursor, user_id, current_user["username"])
        db_id = db_info["db_id"]
        user_mysql_db = db_info["mysql_db_name"]

        clean_tbl = clean_identifier(table_name, "sheet_table", max_len=55)
        fqn_sql, plain_fqn, _, _ = qualify_table_ref(f"{user_mysql_db}.{clean_tbl}")

        cursor.execute(
            """
            SELECT table_id
            FROM user_tables
            WHERE user_id = %s AND (LOWER(table_name) = %s OR mysql_table_name = %s)
            LIMIT 1
            """,
            (user_id, table_name.lower(), plain_fqn),
        )
        if cursor.fetchone():
            connection.commit()
            raise HTTPException(
                status_code=409,
                detail=f'A table named "{table_name}" (or `{clean_tbl}`) already exists in "{user_mysql_db}". Choose a different name.',
            )

        col_defs = ["`_querra_id` INT AUTO_INCREMENT PRIMARY KEY"]
        for col in prepared_cols:
            null_sql = "NULL" if col["is_nullable"] else "NOT NULL"
            col_defs.append(f"`{col['column_name']}` {col['sql_type']} {null_sql}")

        create_sql = (
            f"CREATE TABLE {fqn_sql} (\n"
            + ",\n".join(col_defs)
            + "\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        )
        cursor.execute(create_sql)
        created_physical = True

        if converted_rows:
            col_names_sql = ", ".join(f"`{c['column_name']}`" for c in prepared_cols)
            placeholders = ", ".join(["%s"] * len(prepared_cols))
            insert_sql = f"INSERT INTO {fqn_sql} ({col_names_sql}) VALUES ({placeholders})"
            for start in range(0, len(converted_rows), INSERT_BATCH_SIZE):
                cursor.executemany(
                    insert_sql, converted_rows[start : start + INSERT_BATCH_SIZE]
                )

        cursor.execute(
            """
            INSERT INTO user_tables (db_id, user_id, table_name, mysql_table_name, source_type, row_count)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                db_id,
                user_id,
                table_name,
                plain_fqn,
                payload.source_type,
                len(converted_rows),
            ),
        )
        new_table_id = cursor.lastrowid

        col_meta_rows = [
            (
                new_table_id,
                c["column_name"],
                c["data_type"],
                c["is_nullable"],
                c["column_order"],
            )
            for c in prepared_cols
        ]
        cursor.executemany(
            """
            INSERT INTO table_columns (table_id, column_name, data_type, is_nullable, column_order)
            VALUES (%s, %s, %s, %s, %s)
            """,
            col_meta_rows,
        )
        connection.commit()

        return {
            "message": f'Saved "{table_name}" ({len(converted_rows):,} rows) into {user_mysql_db}.{clean_tbl}.',
            "table": {
                "table_id": new_table_id,
                "db_id": db_id,
                "db_name": user_mysql_db,
                "table_name": table_name,
                "mysql_table_name": clean_tbl,
                "mysql_fqn": plain_fqn,
                "source_type": payload.source_type,
                "row_count": len(converted_rows),
                "columns": [
                    {
                        "column_name": c["column_name"],
                        "data_type": c["data_type"],
                        "is_nullable": bool(c["is_nullable"]),
                        "column_order": c["column_order"],
                    }
                    for c in prepared_cols
                ],
            },
        }
    except HTTPException:
        if created_physical and cursor is not None and fqn_sql:
            try:
                cursor.execute(f"DROP TABLE IF EXISTS {fqn_sql}")
            except Exception:
                pass
        raise
    except Exception as exc:
        if connection is not None and connection.open:
            connection.rollback()
        if created_physical and cursor is not None and fqn_sql:
            try:
                cursor.execute(f"DROP TABLE IF EXISTS {fqn_sql}")
            except Exception:
                pass
        raise HTTPException(
            status_code=500,
            detail=f"Could not save table to MySQL: {str(exc)}",
        )
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.get("/{table_id}/rows")
def get_table_rows(
    table_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        table, columns = fetch_owned_table_and_columns(
            cursor, table_id, current_user["user_id"]
        )
        fqn_sql, plain_fqn, db_part, tbl_part = qualify_table_ref(
            table["mysql_table_name"]
        )
        col_names = [c["column_name"] for c in columns]
        select_cols = ", ".join(["`_querra_id`"] + [f"`{c}`" for c in col_names])
        offset = (page - 1) * page_size

        cursor.execute(f"SELECT COUNT(*) AS total FROM {fqn_sql}")
        total_rows = int(cursor.fetchone()["total"])

        cursor.execute(
            f"""
            SELECT {select_cols}
            FROM {fqn_sql}
            ORDER BY `_querra_id` ASC
            LIMIT %s OFFSET %s
            """,
            (page_size, offset),
        )
        raw_rows = cursor.fetchall()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    return {
        "table": {
            "table_id": table["table_id"],
            "db_id": table["db_id"],
            "db_name": db_part,
            "table_name": table["table_name"],
            "mysql_table_name": tbl_part,
            "mysql_fqn": plain_fqn,
            "source_type": table["source_type"],
            "row_count": total_rows,
            "columns": [
                {
                    "column_name": c["column_name"],
                    "data_type": c["data_type"],
                    "is_nullable": bool(c["is_nullable"]),
                    "column_order": c["column_order"],
                }
                for c in columns
            ],
        },
        "page": page,
        "page_size": page_size,
        "total_rows": total_rows,
        "rows": [
            {
                "row_id": r["_querra_id"],
                "values": [serialize_value(r.get(col)) for col in col_names],
            }
            for r in raw_rows
        ],
    }


@router.post("/{table_id}/rows", status_code=status.HTTP_201_CREATED)
def add_table_row(
    table_id: int,
    payload: RowPayload,
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        table, columns = fetch_owned_table_and_columns(
            cursor, table_id, current_user["user_id"]
        )
        fqn_sql, _, _, _ = qualify_table_ref(table["mysql_table_name"])

        col_names = []
        values = []
        for col in columns:
            c_name = col["column_name"]
            col_names.append(c_name)
            raw_val = payload.values.get(c_name, "")
            values.append(
                coerce_value(
                    raw_val,
                    col["data_type"],
                    bool(col["is_nullable"]),
                    "New row",
                    c_name,
                )
            )

        cols_sql = ", ".join(f"`{c}`" for c in col_names)
        placeholders = ", ".join(["%s"] * len(col_names))
        cursor.execute(
            f"INSERT INTO {fqn_sql} ({cols_sql}) VALUES ({placeholders})",
            tuple(values),
        )
        new_row_id = cursor.lastrowid
        cursor.execute(
            "UPDATE user_tables SET row_count = row_count + 1 WHERE table_id = %s",
            (table_id,),
        )
        connection.commit()

        return {
            "message": "Row added.",
            "row": {
                "row_id": new_row_id,
                "values": [serialize_value(v) for v in values],
            },
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.put("/{table_id}/rows/{row_id}")
def update_table_row(
    table_id: int,
    row_id: int,
    payload: RowPayload,
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        table, columns = fetch_owned_table_and_columns(
            cursor, table_id, current_user["user_id"]
        )
        fqn_sql, _, _, _ = qualify_table_ref(table["mysql_table_name"])

        col_map = {c["column_name"]: c for c in columns}
        set_clauses = []
        params = []
        for col_name, raw_val in payload.values.items():
            if col_name not in col_map:
                continue
            col = col_map[col_name]
            coerced = coerce_value(
                raw_val,
                col["data_type"],
                bool(col["is_nullable"]),
                f"Row #{row_id}",
                col_name,
            )
            set_clauses.append(f"`{col_name}` = %s")
            params.append(coerced)

        if not set_clauses:
            raise HTTPException(
                status_code=400, detail="No valid columns provided to update."
            )

        params.append(row_id)
        cursor.execute(
            f"UPDATE {fqn_sql} SET {', '.join(set_clauses)} WHERE `_querra_id` = %s",
            tuple(params),
        )
        if cursor.rowcount == 0:
            cursor.execute(
                f"SELECT `_querra_id` FROM {fqn_sql} WHERE `_querra_id` = %s LIMIT 1",
                (row_id,),
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Row not found.")

        connection.commit()
        return {"message": "Row updated."}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.delete("/{table_id}/rows/{row_id}")
def delete_table_row(
    table_id: int,
    row_id: int,
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        table, _ = fetch_owned_table_and_columns(
            cursor, table_id, current_user["user_id"]
        )
        fqn_sql, _, _, _ = qualify_table_ref(table["mysql_table_name"])

        cursor.execute(
            f"DELETE FROM {fqn_sql} WHERE `_querra_id` = %s",
            (row_id,),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Row not found.")

        cursor.execute(
            "UPDATE user_tables SET row_count = GREATEST(row_count - 1, 0) WHERE table_id = %s",
            (table_id,),
        )
        connection.commit()
        return {"message": "Row deleted."}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.delete("/{table_id}")
def delete_table(
    table_id: int,
    current_user: dict = Depends(get_current_user),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        table, _ = fetch_owned_table_and_columns(
            cursor, table_id, current_user["user_id"]
        )
        fqn_sql, _, _, _ = qualify_table_ref(table["mysql_table_name"])

        cursor.execute(
            "DELETE FROM user_tables WHERE table_id = %s AND user_id = %s",
            (table_id, current_user["user_id"]),
        )
        connection.commit()

        cursor.execute(f"DROP TABLE IF EXISTS {fqn_sql}")
        return {"message": f'Table "{table["table_name"]}" deleted.'}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()
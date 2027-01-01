from fastapi import APIRouter, Depends, HTTPException, status

from database.connection import get_db_connection, get_user_mysql_db_name
from routes.auth import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary")
def get_dashboard_summary(current_user: dict = Depends(get_current_user)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT user_id, queries_count
            FROM users
            WHERE user_id = %s
            LIMIT 1
            """,
            (current_user["user_id"],),
        )
        user = cursor.fetchone()
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User account not found.",
            )

        cursor.execute(
            """
            SELECT db_id, db_name, description, created_at
            FROM user_databases
            WHERE user_id = %s
            ORDER BY db_id ASC
            LIMIT 1
            """,
            (current_user["user_id"],),
        )
        database = cursor.fetchone()

        table_stats = {"saved_tables_count": 0, "total_rows_stored": 0}
        if database is not None:
            cursor.execute(
                """
                SELECT COUNT(*) AS saved_tables_count,
                       COALESCE(SUM(row_count), 0) AS total_rows_stored
                FROM user_tables
                WHERE user_id = %s AND db_id = %s
                """,
                (current_user["user_id"], database["db_id"]),
            )
            table_stats = cursor.fetchone() or table_stats

        return {
            "active_database": (
                {
                    "db_id": database["db_id"],
                    "db_name": get_user_mysql_db_name(current_user["username"]),
                    "description": database.get("description") or "",
                    "created_at": (
                        database["created_at"].isoformat()
                        if database.get("created_at")
                        else None
                    ),
                }
                if database is not None
                else None
            ),
            "saved_tables_count": int(table_stats["saved_tables_count"] or 0),
            "total_rows_stored": int(table_stats["total_rows_stored"] or 0),
            "total_queries_executed": int(user["queries_count"] or 0),
        }
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()
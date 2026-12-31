import os
import re
from pathlib import Path
import pymysql
from pymysql import Error
from dotenv import load_dotenv

# Always load backend/.env reliably
ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

SAFE_DB_USER_PART = re.compile(r"[^a-z0-9_]+")


def get_main_db_name() -> str:
    return os.getenv("DB_NAME", "querra_db").strip() or "querra_db"


def get_db_connection():
    """Open and return a new MySQL connection using .env values."""
    connection = pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=get_main_db_name(),
        charset="utf8mb4",
        connect_timeout=10,
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )
    return connection


def get_user_mysql_db_name(username: str) -> str:
    """Return the user's isolated MySQL database name (e.g. querra_user_mayapatel_23)."""
    cleaned = SAFE_DB_USER_PART.sub("_", (username or "").strip().lower()).strip("_")
    if not cleaned:
        raise ValueError("Invalid username for database creation.")
    return f"querra_user_{cleaned[:40]}"


def ensure_user_mysql_db(cursor, user_id: int, username: str) -> dict:
    """Create the user's personal MySQL database and metadata row in querra_db if missing."""
    mysql_db_name = get_user_mysql_db_name(username)

    cursor.execute(
        f"CREATE DATABASE IF NOT EXISTS `{mysql_db_name}` "
        "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    )

    cursor.execute(
        """
        SELECT db_id, db_name, description, created_at
        FROM user_databases
        WHERE user_id = %s
        ORDER BY db_id ASC
        LIMIT 1
        """,
        (user_id,),
    )
    row = cursor.fetchone()
    if not row:
        try:
            cursor.execute(
                """
                INSERT INTO user_databases (user_id, db_name, description)
                VALUES (%s, %s, %s)
                """,
                (user_id, mysql_db_name, "Personal workspace database"),
            )
            new_id = cursor.lastrowid
            cursor.execute(
                """
                SELECT db_id, db_name, description, created_at
                FROM user_databases
                WHERE db_id = %s
                LIMIT 1
                """,
                (new_id,),
            )
            row = cursor.fetchone()
        except pymysql.err.IntegrityError:
            cursor.execute(
                """
                SELECT db_id, db_name, description, created_at
                FROM user_databases
                WHERE user_id = %s
                ORDER BY db_id ASC
                LIMIT 1
                """,
                (user_id,),
            )
            row = cursor.fetchone()

    return {
        "db_id": row["db_id"],
        "db_name": row["db_name"],
        "description": row.get("description") or "",
        "created_at": row.get("created_at"),
        "mysql_db_name": mysql_db_name,
    }


def drop_user_mysql_db(cursor, username: str) -> None:
    """Permanently drop the user's personal MySQL database."""
    mysql_db_name = get_user_mysql_db_name(username)
    cursor.execute(f"DROP DATABASE IF EXISTS `{mysql_db_name}`")


def test_db_connection():
    """Check if the database is reachable. Returns (is_ok, message)."""
    connection = None
    try:
        connection = get_db_connection()
        if connection.open:
            return True, "Connected to MySQL database"
        return False, "Connection could not be established"
    except Error as err:
        return False, str(err)
    finally:
        if connection is not None and connection.open:
            connection.close()
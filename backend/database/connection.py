import os
from pathlib import Path
import pymysql
from pymysql import Error
from dotenv import load_dotenv

# Always load backend/.env reliably
ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)


def get_db_connection():
    """Open and return a new MySQL connection using .env values."""
    connection = pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "querra_db"),
        charset="utf8mb4",
        connect_timeout=10,
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )
    return connection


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
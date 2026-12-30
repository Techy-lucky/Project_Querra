from fastapi import APIRouter, Depends, HTTPException, status

from database.connection import get_db_connection
from routes.auth import get_current_user

router = APIRouter(tags=["Profile"])


@router.get("/api/profile")
def get_profile(current_user: dict = Depends(get_current_user)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT user_id, full_name, username, email, created_at
            FROM users
            WHERE user_id = %s
            LIMIT 1
            """,
            (current_user["user_id"],),
        )
        user = cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found. Please log in again.",
        )

    created_at = user.get("created_at")
    return {
        "user": {
            "user_id": user["user_id"],
            "full_name": user["full_name"],
            "username": user["username"],
            "email": user["email"],
            "created_at": created_at.isoformat() if created_at else None,
            "last_login": None,
        }
    }

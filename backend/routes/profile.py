import pymysql
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr

from database.connection import get_db_connection
from routes.auth import get_current_user
from utils.security import hash_password, verify_password

router = APIRouter(tags=["Profile"])


class ProfileUpdateRequest(BaseModel):
    full_name: str
    email: EmailStr


class PasswordUpdateRequest(BaseModel):
    current_password: str
    new_password: str


#get request to displayy profile details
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


@router.put("/api/profile/password")
def update_password(
    payload: PasswordUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    if not payload.current_password or not payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password and new password cannot be empty.",
        )

    if len(payload.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long.",
        )

    if len(payload.new_password.encode("utf-8")) > 72:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must not exceed 72 bytes.",
        )

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT password_hash
            FROM users
            WHERE user_id = %s
            LIMIT 1
            """,
            (current_user["user_id"],),
        )
        user = cursor.fetchone()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account not found. Please log in again.",
            )

        if not verify_password(payload.current_password, user["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )

        new_password_hash = hash_password(payload.new_password)
        cursor.execute(
            """
            UPDATE users
            SET password_hash = %s
            WHERE user_id = %s
            """,
            (new_password_hash, current_user["user_id"]),
        )
        connection.commit()
        return {"message": "Password updated successfully."}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

#put request to update profile details 
@router.put("/api/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    full_name = payload.full_name.strip()
    email = str(payload.email).strip().lower()

    if not full_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name cannot be empty.",
        )

    if len(full_name) < 2 or len(full_name) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name must be between 2 and 100 characters.",
        )

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT user_id
            FROM users
            WHERE email = %s AND user_id != %s
            LIMIT 1
            """,
            (email, current_user["user_id"]),
        )
        if cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email is already in use.",
            )

        cursor.execute(
            """
            UPDATE users
            SET full_name = %s, email = %s
            WHERE user_id = %s
            """,
            (full_name, email, current_user["user_id"]),
        )
        connection.commit()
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
    except pymysql.err.IntegrityError:
        if connection is not None and connection.open:
            connection.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already in use.",
        )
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

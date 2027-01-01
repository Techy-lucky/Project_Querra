import hmac
import os
import re
from pathlib import Path
from typing import Literal

import jwt
import pymysql
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Path as PathParam, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AliasChoices, BaseModel, EmailStr, Field

from database.connection import get_db_connection
from utils.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

router = APIRouter(prefix="/api/admin", tags=["Admin"])

USERNAME_PATTERN = re.compile(r"^[a-z0-9_]{3,30}$")
admin_bearer_scheme = HTTPBearer(auto_error=False)


class AdminSignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    username: str = Field(min_length=3, max_length=30)
    email: EmailStr
    password: str = Field(min_length=6)
    secret_key: str = Field(
        min_length=1,
        validation_alias=AliasChoices("secret_key", "admin_secret_key"),
    )


class AdminLoginRequest(BaseModel):
    username_or_email: str = Field(min_length=1)
    password: str = Field(min_length=1)
    admin_secret_key: str = Field(min_length=1)


class AdminKeyVerificationRequest(BaseModel):
    secret_key: str


class AdminUserStatusRequest(BaseModel):
    status: Literal["active", "blocked"]


class AdminFeedbackVisibilityRequest(BaseModel):
    show_on_landing: bool


def get_current_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(admin_bearer_scheme),
) -> dict:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please log in.",
        )

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login token. Please log in again.",
        )

    if payload.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied for this account type.",
        )

    try:
        admin_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login token.",
        )
    if admin_id <= 0:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login token.",
        )
    return {"admin_id": admin_id}


def verify_admin_secret(provided_secret: str) -> None:
    configured_secret = os.getenv("ADMIN_SECRET_KEY", "").strip()
    if not configured_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin authentication is not configured.",
        )
    if not hmac.compare_digest(
        provided_secret.encode("utf-8"),
        configured_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin secret key.",
        )


@router.post("/verify-key")
def verify_key(payload: AdminKeyVerificationRequest):
    verify_admin_secret(payload.secret_key)
    return {"valid": True}


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup_admin(payload: AdminSignupRequest):
    verify_admin_secret(payload.secret_key)

    full_name = payload.full_name.strip()
    username = payload.username.strip().lower()
    email = str(payload.email).strip().lower()
    password = payload.password

    if len(full_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name must be between 2 and 100 characters.",
        )
    if not USERNAME_PATTERN.fullmatch(username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username must be 3 to 30 characters using only letters, numbers, and underscores.",
        )
    if len(password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long.",
        )
    if not password.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password cannot be blank.",
        )
    if len(password.encode("utf-8")) > 72:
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
            SELECT admin_id
            FROM admins
            WHERE LOWER(email) = %s OR LOWER(username) = %s
            LIMIT 1
            """,
            (email, username),
        )
        if cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An admin account with this email or username already exists.",
            )

        cursor.execute(
            """
            INSERT INTO admins (full_name, username, email, password_hash)
            VALUES (%s, %s, %s, %s)
            """,
            (full_name, username, email, hash_password(password)),
        )
        connection.commit()
        admin_id = cursor.lastrowid
    except pymysql.err.IntegrityError:
        if connection is not None and connection.open:
            connection.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An admin account with this email or username already exists.",
        )
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    token = create_access_token(admin_id, role="admin")
    return {
        "message": "Admin account created successfully.",
        "token": token,
        "admin": {
            "admin_id": admin_id,
            "full_name": full_name,
            "username": username,
            "email": email,
        },
    }


@router.post("/login")
def login_admin(payload: AdminLoginRequest):
    verify_admin_secret(payload.admin_secret_key)
    identifier = payload.username_or_email.strip().lower()
    if not identifier or not payload.password.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your admin username/email and password.",
        )
    if len(payload.password.encode("utf-8")) > 72:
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
            SELECT admin_id, full_name, username, email, password_hash
            FROM admins
            WHERE LOWER(email) = %s OR LOWER(username) = %s
            LIMIT 1
            """,
            (identifier, identifier),
        )
        admin = cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    if not admin or not verify_password(payload.password, admin["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin username/email or password.",
        )

    token = create_access_token(admin["admin_id"], role="admin")
    return {
        "message": "Admin login successful.",
        "token": token,
        "admin": {
            "admin_id": admin["admin_id"],
            "full_name": admin["full_name"],
            "username": admin["username"],
            "email": admin["email"],
        },
    }


@router.get("/stats")
def get_admin_stats(_admin: dict = Depends(get_current_admin)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT
              (SELECT COUNT(*) FROM users) AS total_users,
              (SELECT COUNT(*) FROM users WHERE status = 'blocked') AS blocked_users,
              (SELECT COALESCE(SUM(queries_count), 0) FROM users) AS total_queries_executed,
              (SELECT ROUND(AVG(rating), 1) FROM feedback) AS average_rating
            """
        )
        row = cursor.fetchone()
        return {
            "total_users": int(row["total_users"] or 0),
            "blocked_users": int(row["blocked_users"] or 0),
            "total_queries_executed": int(row["total_queries_executed"] or 0),
            "average_rating": float(row["average_rating"] or 0.0),
        }
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.get("/users")
def get_admin_users(
    search: str | None = Query(default=None, max_length=100),
    _admin: dict = Depends(get_current_admin),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        search_term = search.strip() if search else ""
        if search_term:
            like_term = f"%{search_term}%"
            cursor.execute(
                """
                SELECT user_id, full_name, username, email, created_at, status
                FROM users
                WHERE full_name LIKE %s OR username LIKE %s OR email LIKE %s
                ORDER BY created_at DESC
                """,
                (like_term, like_term, like_term),
            )
        else:
            cursor.execute(
                """
                SELECT user_id, full_name, username, email, created_at, status
                FROM users
                ORDER BY created_at DESC
                """
            )
        return {"users": cursor.fetchall()}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.patch("/users/{user_id}/status")
def update_admin_user_status(
    payload: AdminUserStatusRequest,
    user_id: int = PathParam(gt=0),
    _admin: dict = Depends(get_current_admin),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            "UPDATE users SET status = %s WHERE user_id = %s",
            (payload.status, user_id),
        )
        cursor.execute(
            "SELECT user_id, status FROM users WHERE user_id = %s LIMIT 1",
            (user_id,),
        )
        user = cursor.fetchone()
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found.",
            )
        connection.commit()
        return {"user_id": user["user_id"], "status": user["status"]}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.get("/feedback")
def get_admin_feedback(_admin: dict = Depends(get_current_admin)):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT feedback.feedback_id, feedback.user_id,
                   users.full_name AS user_name, users.username,
                   feedback.rating, feedback.comment, feedback.status,
                   feedback.created_at, feedback.show_on_landing
            FROM feedback
            JOIN users ON users.user_id = feedback.user_id
            ORDER BY feedback.created_at DESC
            """
        )
        return {"feedback": cursor.fetchall()}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()


@router.patch("/feedback/{feedback_id}/visibility")
def update_feedback_visibility(
    payload: AdminFeedbackVisibilityRequest,
    feedback_id: int = PathParam(gt=0),
    _admin: dict = Depends(get_current_admin),
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            "UPDATE feedback SET show_on_landing = %s WHERE feedback_id = %s",
            (payload.show_on_landing, feedback_id),
        )
        cursor.execute(
            """
            SELECT feedback_id, show_on_landing
            FROM feedback
            WHERE feedback_id = %s
            LIMIT 1
            """,
            (feedback_id,),
        )
        feedback = cursor.fetchone()
        if feedback is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Feedback not found.",
            )
        connection.commit()
        return {
            "feedback_id": feedback["feedback_id"],
            "show_on_landing": bool(feedback["show_on_landing"]),
        }
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()
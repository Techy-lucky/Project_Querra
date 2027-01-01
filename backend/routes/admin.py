import hmac
import os
import re
from pathlib import Path

import pymysql
from dotenv import load_dotenv
from fastapi import APIRouter, HTTPException, status
from pydantic import AliasChoices, BaseModel, EmailStr, Field

from database.connection import get_db_connection
from utils.security import create_access_token, hash_password, verify_password

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

router = APIRouter(prefix="/api/admin", tags=["Admin"])

USERNAME_PATTERN = re.compile(r"^[a-z0-9_]{3,30}$")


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
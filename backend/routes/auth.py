import re
import jwt
import pymysql
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr
from database.connection import (
    drop_user_mysql_db,
    ensure_user_mysql_db,
    get_db_connection,
    get_user_mysql_db_name,
)
from utils.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
bearer_scheme = HTTPBearer(auto_error=False)

USERNAME_PATTERN = re.compile(r"^[a-z0-9_]{3,30}$")


class SignupRequest(BaseModel):
    full_name: str
    username: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    identifier: str  # Email or username
    password: str


class DeleteAccountRequest(BaseModel):
    password: str


def serialize_user(row: dict) -> dict:
    """Return safe user fields without password_hash."""
    created_at = row.get("created_at")
    return {
        "user_id": row["user_id"],
        "full_name": row["full_name"],
        "username": row["username"],
        "email": row["email"],
        "mysql_db_name": get_user_mysql_db_name(row["username"]),
        "status": row["status"],
        "queries_count": row["queries_count"],
        "created_at": created_at.isoformat() if created_at else None,
    }


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> dict:
    """Validate the Bearer JWT token and load the user from MySQL."""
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

    if payload.get("role") != "user":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied for this account type.",
        )

    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login token.",
        )

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT user_id, full_name, username, email, status, queries_count, created_at
            FROM users
            WHERE user_id = %s
            LIMIT 1
            """,
            (user_id,),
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

    if user["status"] == "blocked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been blocked by the administrator.",
        )

    return serialize_user(user)


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest):
    full_name = payload.full_name.strip()
    username = payload.username.strip().lower()
    email = str(payload.email).strip().lower()
    password = payload.password

    if len(full_name) < 2 or len(full_name) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name must be between 2 and 100 characters.",
        )

    if not USERNAME_PATTERN.match(username):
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

    password_hash = hash_password(password)

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        cursor.execute("SELECT user_id FROM users WHERE email = %s LIMIT 1", (email,))
        if cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )

        cursor.execute(
            "SELECT user_id FROM users WHERE username = %s LIMIT 1",
            (username,),
        )
        if cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken.",
            )

        cursor.execute(
            """
            INSERT INTO users (full_name, username, email, password_hash)
            VALUES (%s, %s, %s, %s)
            """,
            (full_name, username, email, password_hash),
        )
        new_user_id = cursor.lastrowid

        # Automatically create personal MySQL database: querra_user_<username>
        ensure_user_mysql_db(cursor, new_user_id, username)
        connection.commit()

        cursor.execute(
            """
            SELECT user_id, full_name, username, email, status, queries_count, created_at
            FROM users
            WHERE user_id = %s
            LIMIT 1
            """,
            (new_user_id,),
        )
        user = cursor.fetchone()
    except pymysql.err.IntegrityError:
        if connection is not None and connection.open:
            connection.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email or username is already registered.",
        )
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    token = create_access_token(user["user_id"], role="user")
    return {
        "message": "Account created successfully",
        "token": token,
        "user": serialize_user(user),
    }


@router.post("/login")
def login(payload: LoginRequest):
    identifier = payload.identifier.strip().lower()
    password = payload.password

    if not identifier or not password.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter both your email/username and password.",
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
            SELECT user_id, full_name, username, email, password_hash, status, queries_count, created_at
            FROM users
            WHERE LOWER(email) = %s OR LOWER(username) = %s
            LIMIT 1
            """,
            (identifier, identifier),
        )
        user = cursor.fetchone()

        if not user or not verify_password(password, user["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email/username or password.",
            )

        if user["status"] == "blocked":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been blocked by the administrator.",
            )

        # Ensure personal MySQL database exists even for accounts created earlier
        ensure_user_mysql_db(cursor, user["user_id"], user["username"])
        connection.commit()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    token = create_access_token(user["user_id"], role="user")
    return {
        "message": "Login successful",
        "token": token,
        "user": serialize_user(user),
    }


@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return {"user": current_user}


@router.delete("/account")
def delete_my_account(
    payload: DeleteAccountRequest,
    current_user: dict = Depends(get_current_user),
):
    """Verify password, drop the user's personal MySQL DB, and cascade-delete their account."""
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            "SELECT password_hash, username FROM users WHERE user_id = %s LIMIT 1",
            (current_user["user_id"],),
        )
        user_row = cursor.fetchone()
        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect password. Account was not deleted.",
            )

        # Drop personal MySQL database first, then delete user row (cascades metadata in querra_db)
        drop_user_mysql_db(cursor, user_row["username"])
        cursor.execute("DELETE FROM users WHERE user_id = %s", (current_user["user_id"],))
        connection.commit()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()

    return {"message": "Your account and personal database have been deleted."}
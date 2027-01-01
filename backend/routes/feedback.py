from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from database.connection import get_db_connection
from routes.auth import get_current_user

router = APIRouter(prefix="/api/feedback", tags=["Feedback"])


class FeedbackRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=1, max_length=500)


@router.post("/")
def submit_feedback(
    payload: FeedbackRequest,
    current_user: dict = Depends(get_current_user),
):
    comment = payload.comment.strip()
    if not comment:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please write a short feedback message.",
        )

    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT 1
            FROM feedback
            WHERE user_id = %s
              AND created_at >= NOW() - INTERVAL 24 HOUR
            LIMIT 1
            """,
            (current_user["user_id"],),
        )
        if cursor.fetchone() is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="You have already submitted feedback. Please try again later.",
            )

        cursor.execute(
            """
            INSERT INTO feedback (user_id, rating, comment, status)
            VALUES (%s, %s, %s, 'approved')
            """,
            (current_user["user_id"], payload.rating, comment),
        )
        connection.commit()
        return {
            "message": "Feedback submitted successfully.",
            "feedback_id": cursor.lastrowid,
        }
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()



@router.get("/public")
def get_public_feedback():
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT feedback.feedback_id, feedback.rating, feedback.comment,
                   users.full_name AS user_name, feedback.created_at
            FROM feedback
            JOIN users ON users.user_id = feedback.user_id
            WHERE feedback.status = 'approved'
              AND feedback.show_on_landing = 1
            ORDER BY feedback.created_at DESC
            """
        )
        return {"feedback": cursor.fetchall()}
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.open:
            connection.close()
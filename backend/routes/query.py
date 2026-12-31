import time
from typing import Any, List

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from utils.ai_helper import ask_gemini_direct

router = APIRouter(prefix="/api/query", tags=["Query"])


class DirectQueryRequest(BaseModel):
    table_label: str = Field(default="Sheet1", max_length=120)
    headers: List[str]
    rows: List[List[Any]]
    question: str = Field(min_length=1, max_length=500)


@router.post("/direct")
def run_direct_query(payload: DirectQueryRequest):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question.")

    if not payload.headers or not payload.rows:
        raise HTTPException(
            status_code=400,
            detail="Upload or paste spreadsheet data before running a query.",
        )

    started = time.perf_counter()

    try:
        ai_result = ask_gemini_direct(
            table_label=payload.table_label.strip() or "Sheet1",
            headers=payload.headers,
            rows=payload.rows,
            question=question,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    except Exception as exc:
        err_text = str(exc)
        if "429" in err_text or "RESOURCE_EXHAUSTED" in err_text:
            raise HTTPException(
                status_code=429,
                detail="Gemini free-tier rate limit reached. Wait about a minute and try again.",
            )
        raise HTTPException(
            status_code=502,
            detail=f"AI query failed: {err_text}",
        )

    elapsed_ms = int((time.perf_counter() - started) * 1000)

    return {
        "response_type": ai_result["response_type"],
        "summary": ai_result["summary"],
        "columns": ai_result["columns"],
        "rows": ai_result["rows"],
        "row_count": len(ai_result["rows"]),
        "sql_hint": ai_result["sql_hint"],
        "execution_ms": elapsed_ms,
        "source_mode": "direct_ai",
    }
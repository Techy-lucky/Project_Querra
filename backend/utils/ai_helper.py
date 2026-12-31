import csv
import io
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv
from google import genai

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)


def get_ai_settings() -> Dict[str, Any]:
    """Read Gemini settings from backend/.env with safe defaults."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model_name = os.getenv("GEMINI_MODEL", "").strip() or "gemini-3.5-flash-lite"
    max_rows_raw = os.getenv("DIRECT_AI_MAX_ROWS", "").strip() or "1000"
    return {
        "api_key": api_key,
        "model_name": model_name,
        "max_rows": int(max_rows_raw),
    }


def clean_table_name(label: str) -> str:
    """Turn a sheet tab name into a safe MySQL-style table name."""
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", label.strip().lower()).strip("_")
    if not cleaned:
        return "uploaded_sheet"
    if cleaned[0].isdigit():
        cleaned = "tbl_" + cleaned
    return cleaned


def is_sql_only_question(question: str) -> bool:
    """Detect when the user is explicitly asking for SQL instead of result rows."""
    text = question.lower().strip()
    patterns = [
        r"\b(give|show|write|generate|provide|return|make|create)\s+(me\s+)?(only\s+|just\s+)?(the\s+|a\s+)?(my)?sql\b",
        r"\b(my)?sql\s+(query|statement|code|only)\b",
        r"\b(only|just)\b.*\b(my)?sql\b",
        r"\b(only|just)\b.*\bquery\b",
        r"\bquery\s+only\b",
        r"\bconvert\b.*\b(my)?sql\b",
        r"\bnot\s+(the\s+)?(result|data|table|rows|answer)\b.*\b(query|sql)\b",
        r"\b(query|sql)\b.*\b(not|without|no)\s+(the\s+)?(result|data|table|rows|answer)\b",
    ]
    return any(re.search(pattern, text) for pattern in patterns)


def rows_to_compact_csv(headers: List[str], rows: List[List[Any]]) -> str:
    """Convert headers and rows into compact CSV text to reduce input tokens."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["" if h is None else str(h) for h in headers])
    for row in rows:
        writer.writerow(["" if cell is None else str(cell) for cell in row])
    return buffer.getvalue()


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    """Parse JSON safely even if extra text or markdown fences surround it."""
    cleaned = raw_text.strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    match = re.search(r"\{[\s\S]*\}", cleaned)
    if not match:
        raise RuntimeError("AI returned an unreadable format. Please try again.")

    try:
        parsed = json.loads(match.group(0))
    except json.JSONDecodeError:
        raise RuntimeError("AI returned invalid JSON. Please rephrase your question.")

    if not isinstance(parsed, dict):
        raise RuntimeError("AI response JSON was not an object.")
    return parsed


def ask_gemini_direct(
    table_label: str,
    headers: List[str],
    rows: List[List[Any]],
    question: str,
) -> Dict[str, Any]:
    """Query up to DIRECT_AI_MAX_ROWS rows directly using Gemini."""
    settings = get_ai_settings()
    api_key = settings["api_key"]
    model_name = settings["model_name"]
    max_rows = settings["max_rows"]

    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing in backend/.env.")

    if len(rows) > max_rows:
        raise ValueError(
            f'"{table_label}" has {len(rows):,} rows, which exceeds the '
            f"{max_rows:,}-row direct AI limit. Save it to the database to run SQL queries accurately."
        )

    sql_only = is_sql_only_question(question)
    client = genai.Client(api_key=api_key)

    if sql_only:
        table_name = clean_table_name(table_label)
        sample_rows = rows[:10]
        csv_data = rows_to_compact_csv(headers, sample_rows)

        system_text = (
            "You are Querra AI, a MySQL assistant. "
            "Write ONLY a MySQL SELECT query for the user's question using the sample CSV rows "
            "to identify the real column headers (the first few rows may be title rows instead of headers). "
            f"Use `{table_name}` as the table name, wrap column names containing spaces or special characters "
            "in backticks, and end the query with a semicolon. "
            "Do NOT return result rows or a summary. "
            'Reply ONLY with valid JSON: {"sql_query": "SELECT ...;"}. '
            "Never include markdown code fences."
        )

        prompt = (
            f"Suggested Table Name: {table_name}\n"
            f"Question: {question.strip()}\n\n"
            f"Sample CSV Data (first {len(sample_rows)} rows):\n{csv_data}"
        )

        interaction = client.interactions.create(
            model=model_name,
            system_instruction=system_text,
            input=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
            },
            store=False,
        )

        raw_text = getattr(interaction, "output_text", "") or ""
        if not raw_text:
            raise RuntimeError("Gemini returned an empty response.")

        parsed = extract_json_object(raw_text)
        sql_query = str(
            parsed.get("sql_query")
            or parsed.get("sql_hint")
            or parsed.get("sql")
            or ""
        ).strip()

        if not sql_query:
            raise RuntimeError(
                "Gemini did not return a SQL query. Please rephrase your question."
            )

        return {
            "response_type": "sql_only",
            "summary": "",
            "columns": [],
            "rows": [],
            "sql_hint": sql_query,
        }

    csv_data = rows_to_compact_csv(headers, rows)

    system_text = (
        "You are Querra AI, a spreadsheet analyst. "
        "Answer ONLY using the CSV rows provided. "
        "The first few rows may occasionally be title rows instead of headers. "
        "Reply ONLY with valid JSON containing these exact keys: "
        '{"summary": "short direct answer", '
        '"columns": ["col1", "col2"], '
        '"rows": [["val1", "val2"]]}. '
        "Do NOT include any SQL query. "
        "If the question asks for a single count or summary, keep columns and rows empty "
        "or return a small 1-row table. Never include markdown code fences."
    )

    prompt = (
        f"Sheet / Table Name: {table_label}\n"
        f"Question: {question.strip()}\n\n"
        f"CSV Data:\n{csv_data}"
    )

    interaction = client.interactions.create(
        model=model_name,
        system_instruction=system_text,
        input=prompt,
        response_format={
            "type": "text",
            "mime_type": "application/json",
        },
        store=False,
    )

    raw_text = getattr(interaction, "output_text", "") or ""
    if not raw_text:
        raise RuntimeError("Gemini returned an empty response.")

    parsed = extract_json_object(raw_text)

    columns = parsed.get("columns")
    result_rows = parsed.get("rows")
    if not isinstance(columns, list):
        columns = []
    if not isinstance(result_rows, list):
        result_rows = []

    return {
        "response_type": "data",
        "summary": str(parsed.get("summary") or ""),
        "columns": [str(col) for col in columns],
        "rows": [
            ["" if val is None else str(val) for val in row]
            for row in result_rows
            if isinstance(row, list)
        ],
        "sql_hint": "",
    }
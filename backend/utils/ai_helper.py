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


def detect_query_intent(question: str) -> str:
    """Return 'sql_only', 'data_and_sql', or 'data' for unsaved Direct AI queries."""
    text = re.sub(r"\s+", " ", question.lower().strip())

    if re.search(r"\b(no|not|without)\s+(any\s+|the\s+)?(my)?sql\b", text):
        return "data"

    if not re.search(r"\b(my)?sql\b", text):
        return "data"

    only_sql_cue = bool(
        re.search(
            r"\b(only|just)\s+(the\s+|a\s+)?(my)?sql\b"
            r"|\b(my)?sql\s+(query\s+)?only\b"
            r"|\bquery\s+only\b"
            r"|\b(not|without|no)\s+(the\s+)?(result|results|data|rows|table|answer|output|details?)\b"
            r"|\bconvert\b.*\b(to|into)\s+(my)?sql\b",
            text,
        )
    )
    if only_sql_cue:
        return "sql_only"

    both_cue = bool(
        re.search(
            r"\b(also|along with|as well|together with|plus|both)\b"
            r"|\bwith\s+(the\s+|a\s+)?(my)?sql\b"
            r"|\band\s+(give|show|write|generate|provide|include|return|print)\b.*\b(my)?sql\b"
            r"|\b(my)?sql\b.*\band\s+(result|results|data|rows|table|details?|output)\b",
            text,
        )
    )
    if both_cue:
        return "data_and_sql"

    asks_data = bool(
        re.search(
            r"\b(show|list|find|get|fetch|display|give)\s+(me\s+)?(all\s+|the\s+)?(students?|rows?|records?|details?|data|names?|employees?|items?)\b",
            text,
        )
    )
    if asks_data:
        return "data_and_sql"

    return "sql_only"


def rows_to_compact_csv(headers: List[str], rows: List[List[Any]]) -> str:
    """Convert headers and rows into compact CSV text to reduce input tokens."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["" if h is None else str(h) for h in headers])
    for row in rows:
        writer.writerow(["" if cell is None else str(cell) for cell in row])
    return buffer.getvalue()


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    """Parse JSON safely even if extra text, fences, newlines, or \' appear."""
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^```(?:json|sql)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    candidates = [cleaned]
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match and match.group(0) != cleaned:
        candidates.append(match.group(0))

    for text in candidates:
        fixed = re.sub(r"(?<!\\)\\'", "'", text)
        fixed_no_comma = re.sub(r",\s*([}\]])", r"\1", fixed)
        for attempt in (text, fixed, fixed_no_comma):
            try:
                parsed = json.loads(attempt, strict=False)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                continue

    print("[Querra AI invalid JSON raw]:", repr(raw_text[:600]))
    raise RuntimeError("AI returned invalid JSON. Please rephrase your question.")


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

    intent = detect_query_intent(question)
    table_name = clean_table_name(table_label)
    client = genai.Client(api_key=api_key)

    if intent == "sql_only":
        sample_rows = rows[:10]
        csv_data = rows_to_compact_csv(headers, sample_rows)

        system_text = (
            "You are Querra AI, a MySQL assistant. "
            "Write ONLY a MySQL SELECT query using the sample CSV rows to identify real column headers "
            "(the first few rows may be title rows instead of headers). "
            f"Use `{table_name}` as the table name, wrap column names in backticks, "
            "use LOWER(col) LIKE '%keyword%' for partial/case-insensitive name or text searches, "
            "and end the query with a semicolon. Do NOT return result rows or a summary. "
            'Reply ONLY with valid JSON: {"sql_query": "SELECT ...;"}. Never include markdown fences.'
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
            response_format={"type": "text", "mime_type": "application/json"},
            store=False,
        )

        raw_text = getattr(interaction, "output_text", "") or ""
        if not raw_text:
            raise RuntimeError("Gemini returned an empty response.")

        parsed = extract_json_object(raw_text)
        sql_query = str(
            parsed.get("sql_query") or parsed.get("sql_hint") or parsed.get("sql") or ""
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

    if intent == "data_and_sql":
        system_text = (
            "You are Querra AI, a spreadsheet analyst and MySQL assistant. "
            "Answer the question using ONLY the CSV rows provided (the first few rows may be title rows). "
            "ALSO provide the equivalent MySQL SELECT query using table name "
            f"`{table_name}`, backticks around column names, and LOWER(col) LIKE '%keyword%' for partial/case-insensitive text searches. "
            "Reply ONLY with valid JSON containing these exact keys: "
            '{"summary": "short direct answer", '
            '"columns": ["col1", "col2"], '
            '"rows": [["val1", "val2"]], '
            '"sql_query": "SELECT ...;"}. '
            "Never include markdown code fences."
        )
    else:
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
        response_format={"type": "text", "mime_type": "application/json"},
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

    sql_hint = ""
    if intent == "data_and_sql":
        sql_hint = str(
            parsed.get("sql_query") or parsed.get("sql_hint") or parsed.get("sql") or ""
        ).strip()

    return {
        "response_type": intent,
        "summary": str(parsed.get("summary") or ""),
        "columns": [str(col) for col in columns],
        "rows": [
            ["" if val is None else str(val) for val in row]
            for row in result_rows
            if isinstance(row, list)
        ],
        "sql_hint": sql_hint,
    }


def generate_mysql_query(
    mysql_db_name: str,
    mysql_table_name: str,
    display_table_name: str,
    columns: List[Dict[str, Any]],
    question: str,
    sample_values: Dict[str, List[str]] | None = None,
) -> str:
    """Translate a plain-English question into a single read-only MySQL SELECT query."""
    settings = get_ai_settings()
    api_key = settings["api_key"]
    model_name = settings["model_name"]

    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing in backend/.env.")

    schema_lines = []
    for col in columns:
        nullable = "NULL" if col.get("is_nullable", 1) else "NOT NULL"
        sample_hint = ""
        values = (sample_values or {}).get(col["column_name"], [])
        if values:
            sample_hint = f" | samples: {', '.join(json.dumps(value) for value in values[:2])}"
        schema_lines.append(
            f"- `{col['column_name']}` {col['data_type']} {nullable}{sample_hint}"
        )
    schema_text = "\n".join(schema_lines)
    col_list = ", ".join(f"`{col['column_name']}`" for col in columns)
    fqn_sql = f"`{mysql_db_name}`.`{mysql_table_name}`"

    system_text = (
        "You are Querra AI, a MySQL Text-to-SQL generator. "
        "Generate exactly ONE read-only MySQL SELECT query for the given table schema. "
        "Rules:\n"
        f"1. Start directly with SELECT (no WITH CTEs). Use ONLY the table {fqn_sql}.\n"
        "2. Wrap database, table, and column names in backticks.\n"
        f"3. Do NOT include `_querra_id` unless explicitly asked; when all columns are requested, select: {col_list}.\n"
        "4. PARTIAL & CASE-INSENSITIVE TEXT MATCHING: For names, titles, descriptions, emails, addresses, "
        "or general text searches (unless the user explicitly says 'exact match' or 'equals'), ALWAYS use "
        "LOWER(`col`) LIKE '%keyword%' instead of `=`! "
        "Example: 'student name vedang' -> LOWER(`student_name`) LIKE '%vedang%'. "
        "If the user gives multiple words (e.g. 'vedang gadge'), combine them with AND: "
        "LOWER(`student_name`) LIKE '%vedang%' AND LOWER(`student_name`) LIKE '%gadge%'. "
        "For short fixed values where substrings collide (e.g. gender 'male'/'female', grades 'A'/'A+'), "
        "use LOWER(`col`) = 'value'.\n"
        "5. Never output INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, UNION, INTO, SHOW, or SQL comments.\n"
        "6. Use YEAR(col) / MONTH(col) instead of EXTRACT(... FROM ...) for native date columns. "
        "For VARCHAR/TEXT date columns, inspect the samples and MUST use STR_TO_DATE(col, format) "
        "with the exact format shown (e.g., \"08/09/2026\" -> '%m/%d/%Y', "
        "\"31/01/2025\" -> '%d/%m/%Y', \"2026-08-09\" -> '%Y-%m-%d'); never blindly assume "
        "'%Y-%m-%d'.\n"
        "7. End the query with a single semicolon.\n"
        "8. Correct clear spelling mistakes and common abbreviations in filter values when context "
        "makes the intended category unambiguous (for example, `electical` means `Electrical` and "
        "`comp sci` means `Computer Science`); do not use those typos or abbreviations literally.\n"
        '9. Reply ONLY with valid JSON: {"sql_query": "SELECT ...;"}. Never include markdown fences.'
    )

    prompt = (
        f"Display Name: {display_table_name}\n"
        f"MySQL Table: {fqn_sql}\n"
        f"Columns:\n{schema_text}\n\n"
        f"User Question: {question.strip()}"
    )

    client = genai.Client(api_key=api_key)
    interaction = client.interactions.create(
        model=model_name,
        system_instruction=system_text,
        input=prompt,
        response_format={"type": "text", "mime_type": "application/json"},
        store=False,
    )

    raw_text = getattr(interaction, "output_text", "") or ""
    if not raw_text:
        raise RuntimeError("Gemini returned an empty response.")

    sql_query = ""
    try:
        parsed = extract_json_object(raw_text)
        sql_query = str(
            parsed.get("sql_query") or parsed.get("sql") or parsed.get("sql_hint") or ""
        ).strip()
    except RuntimeError:
        cleaned = re.sub(
            r"^```(?:json|sql)?\s*|\s*```$", "", raw_text.strip(), flags=re.IGNORECASE
        )
        key_match = re.search(
            r'"sql_query"\s*:\s*"(SELECT\b[\s\S]*?)"\s*,?\s*}', cleaned, re.IGNORECASE
        )
        if key_match:
            sql_query = key_match.group(1)
        else:
            sel_match = re.search(r"(SELECT\b[\s\S]*?;)", cleaned, re.IGNORECASE)
            if sel_match:
                sql_query = sel_match.group(1)
        sql_query = (
            sql_query.replace('\\"', '"')
            .replace("\\'", "'")
            .replace("\\n", " ")
            .replace("\\r", " ")
            .replace("\\t", " ")
            .strip()
        )

    if not sql_query:
        raise RuntimeError(
            "Gemini did not return a SQL query. Please rephrase your question."
        )

    return sql_query


def ask_gemini_general(question: str) -> Dict[str, Any]:
    """Answer general AI or SQL conversion questions when no dataset is loaded."""
    settings = get_ai_settings()
    api_key = settings["api_key"]
    model_name = settings["model_name"]

    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing in backend/.env.")

    system_text = (
        "You are Querra AI, a helpful database, MySQL, and spreadsheet assistant. "
        "The user has not attached a dataset. Answer their question directly, or convert "
        "their requirement into a clean MySQL query (for reference only — nothing is executed). "
        "Reply ONLY with valid JSON containing these exact keys: "
        '{"summary": "clear plain-text explanation or answer (leave empty ONLY if the user explicitly asks for just SQL with no explanation)", '
        '"sql_query": "MySQL query ending with a semicolon, or empty string if no SQL is needed"}. '
        "Never include markdown code fences."
    )

    client = genai.Client(api_key=api_key)
    interaction = client.interactions.create(
        model=model_name,
        system_instruction=system_text,
        input=question.strip(),
        response_format={"type": "text", "mime_type": "application/json"},
        store=False,
    )

    raw_text = getattr(interaction, "output_text", "") or ""
    if not raw_text:
        raise RuntimeError("Gemini returned an empty response.")

    parsed = extract_json_object(raw_text)
    summary = str(parsed.get("summary") or "").strip()
    sql_query = str(
        parsed.get("sql_query") or parsed.get("sql") or parsed.get("sql_hint") or ""
    ).strip()

    if not summary and not sql_query:
        raise RuntimeError("Gemini returned an empty answer. Please rephrase your question.")

    if sql_query and not summary:
        resp_type = "sql_only"
    elif sql_query and summary:
        resp_type = "data_and_sql"
    else:
        resp_type = "data"

    return {
        "response_type": resp_type,
        "summary": summary,
        "columns": [],
        "rows": [],
        "sql_hint": sql_query,
    }
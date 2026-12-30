import { useState } from "react";
import * as XLSX from "xlsx";
import "../CSS/workspace.css";
import { useAuth } from "../context/AuthContext";

const ROWS_PER_PAGE = 50;
const COLS_PER_PAGE = 15;
const RES_ROWS_PER_PAGE = 50;
const DIRECT_AI_MAX_ROWS = 1000;
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

function isRowEmpty(row) {
  return row.every((cell) => String(cell ?? "").trim() === "");
}

function parseDelimitedLine(line, delimiter) {
  const cells = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === '"' && !inQuotes && currentCell === "") {
      inQuotes = true;
    } else if (ch === '"' && inQuotes) {
      if (line[i + 1] === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = false;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(currentCell);
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  cells.push(currentCell);
  return cells;
}

function buildSheetObject(rawRows, hasHeader = true) {
  let maxCols = 0;
  for (let r = 0; r < rawRows.length; r++) {
    if (rawRows[r].length > maxCols) {
      maxCols = rawRows[r].length;
    }
  }

  if (maxCols === 0) return null;

  const headers = [];
  for (let c = 0; c < maxCols; c++) {
    if (hasHeader) {
      const value = String(rawRows[0][c] ?? "").trim();
      headers.push(value !== "" ? value : "Col_" + (c + 1));
    } else {
      headers.push("Col_" + (c + 1));
    }
  }

  const startIdx = hasHeader ? 1 : 0;
  const rows = [];
  for (let r = startIdx; r < rawRows.length; r++) {
    const singleRow = [];
    for (let c = 0; c < maxCols; c++) {
      const cell = rawRows[r][c];
      singleRow.push(cell !== undefined && cell !== null ? String(cell) : "");
    }
    rows.push(singleRow);
  }

  return { headers, rows };
}

function shortName(text, maxLen = 18) {
  if (!text) return "";
  return text.length > maxLen ? text.slice(0, maxLen) + "..." : text;
}

// Isolated component so typing in the query box never re-renders the grid
function QueryBar({ onRun, disabled, loading }) {
  const [question, setQuestion] = useState("");

  function submit() {
    if (disabled || loading) return;
    onRun(question);
  }

  function reset() {
    setQuestion("");
  }

  return (
    <div className="ws-query-bar">
      <input
        type="text"
        className="ws-query-input"
        placeholder="Ask a question (or: give me only the SQL query for marks > 30)"
        value={question}
        disabled={disabled}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <button
        type="button"
        className="ws-btn ws-btn-outline"
        disabled={disabled || loading || !question}
        onClick={reset}
      >
        Reset
      </button>
      <button
        type="button"
        className="ws-btn ws-btn-primary"
        disabled={disabled || loading}
        onClick={submit}
      >
        {loading ? "Running..." : "Run AI Query"}
      </button>
    </div>
  );
}

export default function WorkspacePage() {
  const { token } = useAuth();
  const [sheets, setSheets] = useState({});
  const [activeTab, setActiveTab] = useState("");
  const [fileName, setFileName] = useState("");

  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const [editPos, setEditPos] = useState(null); // { type: "head" | "cell", r, c }

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteHasHeader, setPasteHasHeader] = useState(true);
  const [pasteError, setPasteError] = useState("");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState("");
  const [queryResult, setQueryResult] = useState(null);
  const [resPage, setResPage] = useState(0);
  const [copiedSql, setCopiedSql] = useState(false);

  const tabNames = Object.keys(sheets);
  const hasData = tabNames.length > 0;
  const current = hasData ? sheets[activeTab] : { headers: [], rows: [] };

  const totalRows = current.rows.length;
  const totalCols = current.headers.length;
  const totalRowPages = Math.max(1, Math.ceil(totalRows / ROWS_PER_PAGE));
  const totalColPages = Math.max(1, Math.ceil(totalCols / COLS_PER_PAGE));

  const rowStart = rowPage * ROWS_PER_PAGE;
  const colStart = colPage * COLS_PER_PAGE;
  const visibleHeaders = current.headers.slice(
    colStart,
    colStart + COLS_PER_PAGE,
  );
  const visibleRows = current.rows.slice(rowStart, rowStart + ROWS_PER_PAGE);

  const isSqlOnly = queryResult?.response_type === "sql_only";
  const resCols = queryResult?.columns || [];
  const resRows = queryResult?.rows || [];
  const totalResPages = Math.max(
    1,
    Math.ceil(resRows.length / RES_ROWS_PER_PAGE),
  );
  const resStart = resPage * RES_ROWS_PER_PAGE;
  const visibleResRows = resRows.slice(resStart, resStart + RES_ROWS_PER_PAGE);

  const exceedsDirectLimit = hasData && totalRows > DIRECT_AI_MAX_ROWS;
  const saveBtnLabel = hasData
    ? `Save "${shortName(activeTab)}" to Database`
    : "Save to Database";

  function resetQueryState() {
    setQueryError("");
    setQueryResult(null);
    setResPage(0);
    setCopiedSql(false);
  }

  function applyLoadedSheets(newSheets, sourceName) {
    const firstTab = Object.keys(newSheets)[0];
    setSheets(newSheets);
    setActiveTab(firstTab);
    setFileName(sourceName);
    setRowPage(0);
    setColPage(0);
    setEditPos(null);
    setError("");
    setNotice("");
    resetQueryState();
  }

  function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const isCsv = file.name.toLowerCase().endsWith(".csv");
    const baseName = file.name.replace(/\.[^.]+$/, "").trim() || "Sheet1";

    const reader = new FileReader();
    reader.onerror = () => {
      setError("Could not read this file. Please try again.");
    };

    reader.onload = (ev) => {
      try {
        const wb = XLSX.read(ev.target.result, { type: "array" });
        const loaded = {};

        for (let i = 0; i < wb.SheetNames.length; i++) {
          const rawSheetName = wb.SheetNames[i];
          const sheet = wb.Sheets[rawSheetName];
          const raw = XLSX.utils.sheet_to_json(sheet, {
            header: 1,
            defval: "",
            raw: false,
          });

          const nonEmptyRows = raw.filter((row) => !isRowEmpty(row));
          if (nonEmptyRows.length === 0) continue;

          const parsed = buildSheetObject(nonEmptyRows, true);
          if (!parsed) continue;

          const tabLabel =
            isCsv && wb.SheetNames.length === 1 ? baseName : rawSheetName;
          loaded[tabLabel] = parsed;
        }

        if (Object.keys(loaded).length === 0) {
          setError(
            "No readable data found in this file (blank sheets skipped).",
          );
          return;
        }

        applyLoadedSheets(loaded, file.name);
        setPasteOpen(false);
        setPasteError("");
      } catch (err) {
        console.error(err);
        setError(
          "Could not parse this file. Please upload a valid .xlsx, .xls, or .csv file.",
        );
      }
    };

    reader.readAsArrayBuffer(file);
    e.target.value = "";
  }

  function handleLoadPastedData() {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setPasteError(
        "Paste copied rows from Excel, Google Sheets, or CSV first.",
      );
      return;
    }

    const rawLines = trimmed
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "");

    if (rawLines.length === 0) {
      setPasteError("No rows detected in pasted text.");
      return;
    }

    // Use tab for Excel/Sheets copies; fall back to comma for plain CSV pastes
    const delimiter = rawLines[0].includes("\t") ? "\t" : ",";
    const parsedRows = rawLines
      .map((line) => parseDelimitedLine(line, delimiter))
      .filter((row) => !isRowEmpty(row));

    if (parsedRows.length === 0) {
      setPasteError("Could not find any usable cells in the pasted text.");
      return;
    }

    if (pasteHasHeader && parsedRows.length < 2) {
      setPasteError(
        'Include at least one data row below the header, or uncheck "First row is header".',
      );
      return;
    }

    const sheetObj = buildSheetObject(parsedRows, pasteHasHeader);
    if (!sheetObj) {
      setPasteError("Could not read columns from the pasted text.");
      return;
    }

    applyLoadedSheets({ Pasted_Data: sheetObj }, "Pasted Data");
    setPasteText("");
    setPasteError("");
    setPasteOpen(false);
  }

  function switchTab(name) {
    setActiveTab(name);
    setRowPage(0);
    setColPage(0);
    setEditPos(null);
    setNotice("");
    resetQueryState();
  }

  function editHead(realColIdx, val) {
    const nextHeaders = [...current.headers];
    nextHeaders[realColIdx] = val;
    setSheets({
      ...sheets,
      [activeTab]: { headers: nextHeaders, rows: current.rows },
    });
  }

  function editCell(realRowIdx, realColIdx, val) {
    const nextRows = [...current.rows];
    nextRows[realRowIdx] = [...nextRows[realRowIdx]];
    nextRows[realRowIdx][realColIdx] = val;
    setSheets({
      ...sheets,
      [activeTab]: { headers: current.headers, rows: nextRows },
    });
  }

  function handleClear() {
    setSheets({});
    setActiveTab("");
    setFileName("");
    setRowPage(0);
    setColPage(0);
    setEditPos(null);
    setError("");
    setNotice("");
    resetQueryState();
  }

  function handleSavePlaceholder() {
    if (!hasData) return;
    setNotice(
      `Selected sheet "${activeTab}" (${totalRows.toLocaleString()} rows, ${totalCols} columns). Saving to MySQL will be connected in Workspace Part 3.`,
    );
  }

  async function handleRunQuery(qText) {
    const q = qText.trim();
    if (!token) {
      setQueryError("Session expired. Please log in again.");
      return;
    }
    if (!hasData) {
      setQueryError("Upload or paste spreadsheet data first.");
      return;
    }
    if (exceedsDirectLimit) {
      setQueryError(
        `"${activeTab}" exceeds the ${DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI limit. Save it to MySQL first.`,
      );
      return;
    }
    if (!q) {
      setQueryError("Enter a question in plain English first.");
      return;
    }

    setQueryLoading(true);
    setQueryError("");
    setCopiedSql(false);

    try {
      const res = await fetch(`${API_BASE_URL}/api/query/direct`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          table_label: activeTab,
          headers: current.headers,
          rows: current.rows,
          question: q,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "AI query request failed.");
      }

      setQueryResult(data);
      setResPage(0);
    } catch (err) {
      console.error(err);
      setQueryResult(null);
      if (err.name === "TypeError") {
        setQueryError(
          `Cannot reach backend server. Check that FastAPI is running on ${API_BASE_URL}.`,
        );
      } else {
        setQueryError(err.message || "AI query failed.");
      }
    } finally {
      setQueryLoading(false);
    }
  }

  function handleCopySql() {
    if (!queryResult?.sql_hint) return;
    navigator.clipboard?.writeText(queryResult.sql_hint);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1500);
  }

  return (
    <div className="ws-page">
      <div className="ws-container">
        <div className="ws-header">
          <div className="ws-eyebrow">Data Workspace</div>
          <h1 className="ws-title">Workspace</h1>
          <p className="ws-subtitle">
            Import a spreadsheet, review or edit its cells, and query it in
            plain English.
          </p>
        </div>

        {/* Card 01: Upload & Data Preview */}
        <section className="ws-card">
          <div className="ws-card-head">
            <div className="ws-card-head-left">
              <div className="ws-step-badge">01</div>
              <div>
                <h2 className="ws-card-title">Upload & Data Preview</h2>
                <p className="ws-card-sub">
                  Import or edit a spreadsheet before saving it to MySQL.
                </p>
              </div>
            </div>

            {fileName && (
              <span className="ws-file-pill" title={fileName}>
                {fileName}
              </span>
            )}
          </div>

          <div className="ws-toolbar">
            <div className="ws-toolbar-left">
              <label className="ws-btn ws-btn-primary">
                Upload Excel (.xlsx / .csv)
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileUpload}
                  hidden
                />
              </label>

              <button
                type="button"
                className="ws-btn ws-btn-outline"
                onClick={() => {
                  setPasteOpen((prev) => !prev);
                  setPasteError("");
                }}
              >
                {pasteOpen ? "Hide Paste" : "Paste Data"}
              </button>

              {hasData && (
                <button
                  type="button"
                  className="ws-btn ws-btn-ghost"
                  onClick={handleClear}
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              className="ws-btn ws-btn-save"
              disabled={!hasData}
              title={
                hasData
                  ? `Save "${activeTab}" to Database`
                  : "Upload or paste data first"
              }
              onClick={handleSavePlaceholder}
            >
              {saveBtnLabel}
            </button>
          </div>

          {error && <div className="ws-notice ws-notice-error">{error}</div>}
          {notice && <div className="ws-notice ws-notice-info">{notice}</div>}

          {/* Paste panel opens only when "Paste Data" button is clicked */}
          {pasteOpen && (
            <div className="ws-paste-box">
              <div className="ws-paste-header">
                <div>
                  <strong>Paste from Excel</strong>{" "}
                  <span className="ws-paste-hint">
                    Paste tab-separated or comma-separated rows below.
                  </span>
                </div>
                <button
                  type="button"
                  className="ws-pager-btn"
                  onClick={() => {
                    setPasteOpen(false);
                    setPasteError("");
                  }}
                >
                  Close
                </button>
              </div>

              <div className="ws-paste-body">
                <textarea
                  className="ws-paste-textarea"
                  autoFocus
                  placeholder={
                    "Roll_No\tStudent_Name\tDept\tMarks\n101\tAarav Shah\tMCA\t42\n102\tIsha Rao\tMCA\t37"
                  }
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />

                {pasteError && (
                  <div
                    className="ws-notice ws-notice-error"
                    style={{ marginTop: "10px", marginBottom: 0 }}
                  >
                    {pasteError}
                  </div>
                )}

                <div className="ws-paste-actions">
                  <label className="ws-check-label">
                    <input
                      type="checkbox"
                      checked={pasteHasHeader}
                      onChange={(e) => setPasteHasHeader(e.target.checked)}
                    />
                    First row is header
                  </label>

                  <div className="ws-paste-btns">
                    <button
                      type="button"
                      className="ws-btn ws-btn-outline"
                      onClick={() => {
                        setPasteOpen(false);
                        setPasteError("");
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="ws-btn ws-btn-primary"
                      onClick={handleLoadPastedData}
                    >
                      Load Pasted Data
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {hasData ? (
            <>
              <div className="ws-preview-head">
                <div>
                  <span className="ws-preview-title">Spreadsheet preview</span>
                  <span className="ws-preview-meta">
                    {totalRows.toLocaleString()} rows · {totalCols} columns
                    loaded in browser
                  </span>
                </div>
                <span className="ws-status-pill">Unsaved · Local preview</span>
              </div>

              <div className="ws-table-scroll">
                <table className="ws-grid">
                  <thead>
                    <tr>
                      <th className="ws-num-col">#</th>
                      {visibleHeaders.map((col, cIdx) => {
                        const realColIdx = colStart + cIdx;
                        const isEditing =
                          editPos &&
                          editPos.type === "head" &&
                          editPos.c === realColIdx;

                        return (
                          <th
                            key={realColIdx}
                            className={isEditing ? "ws-cell-editing" : ""}
                            onClick={() =>
                              setEditPos({ type: "head", r: -1, c: realColIdx })
                            }
                          >
                            {isEditing ? (
                              <input
                                className="ws-cell-input"
                                autoFocus
                                value={col}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  editHead(realColIdx, e.target.value)
                                }
                                onBlur={() => setEditPos(null)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === "Escape") {
                                    setEditPos(null);
                                  }
                                }}
                              />
                            ) : (
                              <div className="ws-cell-text" title={col}>
                                {col || "\u00A0"}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row, rIdx) => {
                      const realRowIdx = rowStart + rIdx;
                      return (
                        <tr key={realRowIdx}>
                          <td className="ws-num-col">{realRowIdx + 1}</td>
                          {visibleHeaders.map((_, cIdx) => {
                            const realColIdx = colStart + cIdx;
                            const isEditing =
                              editPos &&
                              editPos.type === "cell" &&
                              editPos.r === realRowIdx &&
                              editPos.c === realColIdx;

                            return (
                              <td
                                key={realColIdx}
                                className={isEditing ? "ws-cell-editing" : ""}
                                onClick={() =>
                                  setEditPos({
                                    type: "cell",
                                    r: realRowIdx,
                                    c: realColIdx,
                                  })
                                }
                              >
                                {isEditing ? (
                                  <input
                                    className="ws-cell-input"
                                    autoFocus
                                    value={row[realColIdx] ?? ""}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) =>
                                      editCell(
                                        realRowIdx,
                                        realColIdx,
                                        e.target.value,
                                      )
                                    }
                                    onBlur={() => setEditPos(null)}
                                    onKeyDown={(e) => {
                                      if (
                                        e.key === "Enter" ||
                                        e.key === "Escape"
                                      ) {
                                        setEditPos(null);
                                      }
                                    }}
                                  />
                                ) : (
                                  <div
                                    className="ws-cell-text"
                                    title={row[realColIdx] ?? ""}
                                  >
                                    {row[realColIdx] || "\u00A0"}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="ws-table-footer">
                <div className="ws-tabs">
                  {tabNames.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className={
                        name === activeTab ? "ws-tab ws-tab-active" : "ws-tab"
                      }
                      onClick={() => switchTab(name)}
                    >
                      {name} ({sheets[name].rows.length.toLocaleString()})
                    </button>
                  ))}
                </div>

                <div className="ws-footer-right">
                  {totalRowPages > 1 && (
                    <div className="ws-pager">
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={rowPage === 0}
                        onClick={() => {
                          setRowPage(0);
                          setEditPos(null);
                        }}
                      >
                        First
                      </button>
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={rowPage === 0}
                        onClick={() => {
                          setRowPage(rowPage - 1);
                          setEditPos(null);
                        }}
                      >
                        Prev rows
                      </button>
                      <span className="ws-pager-text">
                        Rows {rowStart + 1}–
                        {Math.min(rowStart + ROWS_PER_PAGE, totalRows)} of{" "}
                        {totalRows.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={rowPage + 1 >= totalRowPages}
                        onClick={() => {
                          setRowPage(rowPage + 1);
                          setEditPos(null);
                        }}
                      >
                        Next rows
                      </button>
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={rowPage + 1 >= totalRowPages}
                        onClick={() => {
                          setRowPage(totalRowPages - 1);
                          setEditPos(null);
                        }}
                      >
                        Last
                      </button>
                    </div>
                  )}

                  {totalColPages > 1 && (
                    <div className="ws-pager">
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={colPage === 0}
                        onClick={() => {
                          setColPage(colPage - 1);
                          setEditPos(null);
                        }}
                      >
                        Prev cols
                      </button>
                      <span className="ws-pager-text">
                        Cols {colStart + 1}–
                        {Math.min(colStart + COLS_PER_PAGE, totalCols)} of{" "}
                        {totalCols}
                      </span>
                      <button
                        type="button"
                        className="ws-pager-btn"
                        disabled={colPage + 1 >= totalColPages}
                        onClick={() => {
                          setColPage(colPage + 1);
                          setEditPos(null);
                        }}
                      >
                        Next cols
                      </button>
                    </div>
                  )}

                  <span className="ws-pager-text">
                    {totalRowPages > 1
                      ? "Select a cell to edit"
                      : `Select a cell to edit · Showing ${
                          totalRows > 0 ? rowStart + 1 : 0
                        }–${Math.min(rowStart + ROWS_PER_PAGE, totalRows)} of ${totalRows.toLocaleString()} rows`}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="ws-empty">
              <p className="ws-empty-title">No spreadsheet loaded yet</p>
              <p className="ws-empty-sub">
                Upload an .xlsx, .xls, or .csv file, or click Paste Data above
                to preview and edit cells here.
              </p>
            </div>
          )}
        </section>

        {/* Card 02: Query with AI (Direct Gemini for <= 1,000 rows) */}
        <section className="ws-card">
          <div className="ws-card-head">
            <div className="ws-card-head-left">
              <div className="ws-step-badge">02</div>
              <div>
                <h2 className="ws-card-title">Query with AI</h2>
                <p className="ws-card-sub">
                  Ask a question in plain English. Add “only SQL query” if you
                  want SQL instead of rows.
                </p>
              </div>
            </div>
          </div>

          <QueryBar
            onRun={handleRunQuery}
            disabled={!hasData || exceedsDirectLimit}
            loading={queryLoading}
          />

          {!hasData ? (
            <div className="ws-banner ws-banner-muted">
              Upload or paste a sheet above first. Sheets up to{" "}
              {DIRECT_AI_MAX_ROWS.toLocaleString()} rows can be queried directly
              with Gemini without saving.
            </div>
          ) : exceedsDirectLimit ? (
            <div className="ws-banner ws-banner-warn">
              <span>
                <strong>Large dataset detected</strong> (
                {totalRows.toLocaleString()} rows exceeds the{" "}
                {DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI limit). Save
                “{activeTab}” to the database so AI can convert your question to
                SQL and query MySQL accurately.
              </span>
              <button
                type="button"
                className="ws-btn ws-btn-save"
                onClick={handleSavePlaceholder}
              >
                {saveBtnLabel}
              </button>
            </div>
          ) : (
            <div className="ws-banner ws-banner-ready">
              <span>
                “{activeTab}” has {totalRows.toLocaleString()} rows (within the{" "}
                {DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI limit). Ask
                a question above — saving to MySQL is optional for this size.
              </span>
            </div>
          )}

          {queryError && (
            <div
              className="ws-notice ws-notice-error"
              style={{ marginTop: "12px", marginBottom: 0 }}
            >
              {queryError}
            </div>
          )}

          {queryResult && (
            <div className="ws-result-block">
              {isSqlOnly ? (
                <div className="ws-sql-box">
                  <div className="ws-sql-head">
                    <span>
                      SUGGESTED SQL ONLY · NOT EXECUTED ON MYSQL ·{" "}
                      {queryResult.execution_ms} ms
                    </span>
                    <button
                      type="button"
                      className="ws-sql-copy"
                      onClick={handleCopySql}
                    >
                      {copiedSql ? "Copied" : "Copy SQL"}
                    </button>
                  </div>
                  <pre className="ws-sql-code">{queryResult.sql_hint}</pre>
                </div>
              ) : (
                <>
                  <div className="ws-result-head">
                    <span className="ws-result-title">Result</span>
                    <span className="ws-pager-text">
                      {resRows.length.toLocaleString()} row
                      {resRows.length === 1 ? "" : "s"} ·{" "}
                      {queryResult.execution_ms} ms
                    </span>
                  </div>

                  {queryResult.summary && (
                    <div
                      className="ws-banner ws-banner-ready"
                      style={{ marginBottom: "12px" }}
                    >
                      <span>{queryResult.summary}</span>
                    </div>
                  )}

                  {resCols.length > 0 && (
                    <>
                      <div className="ws-table-scroll">
                        <table className="ws-grid">
                          <thead>
                            <tr>
                              <th className="ws-num-col">#</th>
                              {resCols.map((col, i) => (
                                <th key={i}>
                                  <div className="ws-cell-text" title={col}>
                                    {col}
                                  </div>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {visibleResRows.map((row, rIdx) => (
                              <tr key={resStart + rIdx}>
                                <td className="ws-num-col">
                                  {resStart + rIdx + 1}
                                </td>
                                {resCols.map((_, cIdx) => {
                                  const val = Array.isArray(row)
                                    ? row[cIdx]
                                    : "";
                                  return (
                                    <td key={cIdx}>
                                      <div
                                        className="ws-cell-text"
                                        title={String(val ?? "")}
                                      >
                                        {val !== undefined &&
                                        val !== null &&
                                        val !== ""
                                          ? String(val)
                                          : "\u00A0"}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="ws-table-footer">
                        <span className="ws-pager-text">
                          Rows {resRows.length > 0 ? resStart + 1 : 0}–
                          {Math.min(
                            resStart + RES_ROWS_PER_PAGE,
                            resRows.length,
                          )}{" "}
                          of {resRows.length.toLocaleString()}
                        </span>

                        {totalResPages > 1 && (
                          <div className="ws-pager">
                            <button
                              type="button"
                              className="ws-pager-btn"
                              disabled={resPage === 0}
                              onClick={() => setResPage(0)}
                            >
                              First
                            </button>
                            <button
                              type="button"
                              className="ws-pager-btn"
                              disabled={resPage === 0}
                              onClick={() => setResPage(resPage - 1)}
                            >
                              Prev
                            </button>
                            <button
                              type="button"
                              className="ws-pager-btn"
                              disabled={resPage + 1 >= totalResPages}
                              onClick={() => setResPage(resPage + 1)}
                            >
                              Next
                            </button>
                            <button
                              type="button"
                              className="ws-pager-btn"
                              disabled={resPage + 1 >= totalResPages}
                              onClick={() => setResPage(totalResPages - 1)}
                            >
                              Last
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

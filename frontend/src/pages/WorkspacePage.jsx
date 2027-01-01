import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { useAuth } from "../context/AuthContext";
import "../CSS/workspace.css";
import { unmergeAndFillVerticalMerges } from "../utils/workspaceSpreadsheet";

const ROWS_PER_PAGE = 50;
const COLS_PER_PAGE = 15;
const RES_ROWS_PER_PAGE = 50;
const DIRECT_AI_MAX_ROWS = 1000;
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const MYSQL_TYPES = [
  "INT",
  "BIGINT",
  "DECIMAL(12,2)",
  "VARCHAR(255)",
  "TEXT",
  "DATE",
  "DATETIME",
  "BOOLEAN",
];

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

function sanitizeSqlName(raw, fallback) {
  let cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) cleaned = fallback;
  if (/^\d/.test(cleaned)) cleaned = `${fallback}_${cleaned}`;
  cleaned = cleaned.slice(0, 55).replace(/_+$/g, "");
  if (cleaned === "_querra_id") cleaned = "user_querra_id";
  return cleaned || fallback;
}

function isValidDateString(text) {
  const m1 = text.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
  if (m1) {
    const y = Number(m1[1]);
    const mo = Number(m1[2]);
    const d = Number(m1[3]);
    return y >= 1000 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
  }
  const m2 = text.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
  if (m2) {
    const d = Number(m2[1]);
    const mo = Number(m2[2]);
    const y = Number(m2[3]);
    return y >= 1000 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
  }
  return false;
}

function isValidDateTimeString(text) {
  const parts = text.split(/[ T]/);
  if (parts.length !== 2) return false;
  return (
    isValidDateString(parts[0]) && /^\d{2}:\d{2}(:\d{2})?$/.test(parts[1])
  );
}

function inferColumnType(dataRows, colIdx) {
  const values = [];
  for (let i = 0; i < dataRows.length; i++) {
    const val = String(dataRows[i]?.[colIdx] ?? "").trim();
    if (val !== "") values.push(val);
  }

  if (values.length === 0) return "VARCHAR(255)";

  let allInt = true;
  let needsBigInt = false;
  let allDecimal = true;
  let anyDecimalPoint = false;
  let allBool = true;
  let allDate = true;
  let allDateTime = true;
  let maxLen = 0;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v.length > maxLen) maxLen = v.length;

    const noComma = v.replace(/,/g, "");
    if (allInt) {
      const isLeadingZero = /^0\d+$/.test(noComma);
      if (!/^[+-]?\d+$/.test(noComma) || isLeadingZero) {
        allInt = false;
      } else {
        const num = Number(noComma);
        if (!Number.isSafeInteger(num)) {
          allInt = false;
        } else if (num < -2147483648 || num > 2147483647) {
          needsBigInt = true;
        }
      }
    }

    if (allDecimal) {
      if (!/^[+-]?\d+(\.\d{1,2})?$/.test(noComma)) {
        allDecimal = false;
      } else {
        if (noComma.includes(".")) anyDecimalPoint = true;
        const absVal = Math.abs(Number(noComma));
        if (!Number.isFinite(absVal) || absVal >= 10000000000) {
          allDecimal = false;
        }
      }
    }

    if (allBool) {
      const low = v.toLowerCase();
      if (!["true", "false", "yes", "no"].includes(low)) {
        allBool = false;
      }
    }

    if (allDate && !isValidDateString(v)) allDate = false;
    if (allDateTime && !isValidDateTimeString(v)) allDateTime = false;
  }

  if (allInt) return needsBigInt ? "BIGINT" : "INT";
  if (allDecimal && anyDecimalPoint) return "DECIMAL(12,2)";
  if (allBool) return "BOOLEAN";
  if (allDate) return "DATE";
  if (allDateTime) return "DATETIME";
  return maxLen > 255 ? "TEXT" : "VARCHAR(255)";
}

// Auto-skip title/subtitle banner rows and placeholder Col_2 / Col_3 labels
function detectBestHeaderRow(allRows) {
  let maxCols = 0;
  for (let i = 0; i < Math.min(allRows.length, 10); i++) {
    if ((allRows[i] || []).length > maxCols) maxCols = allRows[i].length;
  }
  if (maxCols <= 1) return 0;

  const limit = Math.min(allRows.length, 10);
  for (let i = 0; i < limit; i++) {
    const row = allRows[i] || [];
    let realCount = 0;
    for (let c = 0; c < row.length; c++) {
      const v = String(row[c] ?? "").trim();
      if (v !== "" && !/^col_\d+$/i.test(v)) realCount++;
    }
    if (realCount >= Math.max(2, Math.ceil(maxCols * 0.6))) {
      return i;
    }
  }
  return 0;
}

function buildSchemaColumns(allRows, headerRowIdx) {
  const headerRow = allRows[headerRowIdx] || [];
  const dataRows = allRows.slice(headerRowIdx + 1).filter((r) => !isRowEmpty(r));
  let maxCols = headerRow.length;
  for (let i = 0; i < dataRows.length; i++) {
    if (dataRows[i].length > maxCols) maxCols = dataRows[i].length;
  }

  const cols = [];
  for (let c = 0; c < maxCols; c++) {
    const rawName = String(headerRow[c] ?? "").trim();
    const displayCol = rawName !== "" ? rawName : `Col_${c + 1}`;
    const hasEmpty = dataRows.some((r) => String(r[c] ?? "").trim() === "");

    const samples = [];
    for (let r = 0; r < dataRows.length && samples.length < 2; r++) {
      const v = String(dataRows[r]?.[c] ?? "").trim();
      if (v !== "") samples.push(shortName(v, 24));
    }

    cols.push({
      column_name: displayCol,
      data_type: inferColumnType(dataRows, c),
      is_nullable: true,
      has_empty: hasEmpty,
      sample_preview: samples.join(", ") || "—",
    });
  }
  return { cols, dataRows };
}

// Isolated component so typing in the query box never re-renders the grid
function QueryBar({ onRun, disabled, loading, placeholder }) {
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
        placeholder={placeholder}
        value={question}
        disabled={disabled}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <button
        type="button"
        className="ws-btn ws-btn-primary"
        disabled={disabled || loading}
        onClick={submit}
      >
        {loading ? "Running..." : "Run AI Query"}
      </button>
      <button
        type="button"
        className="ws-btn ws-btn-outline"
        disabled={disabled || loading || !question}
        onClick={reset}
      >
        Reset
      </button>
    </div>
  );
}

export default function WorkspacePage() {
  const { token, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTableHandled = useRef(null);

  // Local upload / paste state
  const [sheets, setSheets] = useState({});
  const [activeTab, setActiveTab] = useState("");
  const [fileName, setFileName] = useState("");
  const [sourceType, setSourceType] = useState("upload");

  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const [editPos, setEditPos] = useState(null);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteHasHeader, setPasteHasHeader] = useState(true);
  const [pasteError, setPasteError] = useState("");

  // Saved tables list used strictly for Card 02 dropdown
  const [savedTables, setSavedTables] = useState([]);
  const [userMysqlDb, setUserMysqlDb] = useState("");
  const [querySource, setQuerySource] = useState("local"); // "local" | "table:<id>"

  // Card 01 view mode: "local" (upload/paste preview) or "saved" (row editor/CRUD)
  const [viewMode, setViewMode] = useState("local");
  const [activeSavedTable, setActiveSavedTable] = useState(null);
  const [savedRows, setSavedRows] = useState([]);
  const [savedPage, setSavedPage] = useState(1);
  const [savedTotalRows, setSavedTotalRows] = useState(0);
  const [savedLoading, setSavedLoading] = useState(false);

  // Shared feedback notices
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Query state
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState("");
  const [queryResult, setQueryResult] = useState(null);
  const [resPage, setResPage] = useState(0);
  const [copiedSql, setCopiedSql] = useState(false);

  // Save to Database / Schema Confirmation modal
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveTableName, setSaveTableName] = useState("");
  const [saveHeaderRowIdx, setSaveHeaderRowIdx] = useState(0);
  const [saveColumns, setSaveColumns] = useState([]);
  const [saveDataRowsCount, setSaveDataRowsCount] = useState(0);
  const [saveSubmitting, setSaveSubmitting] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Row Add / Edit modal (Saved MySQL table)
  const [rowModal, setRowModal] = useState(null);
  const [rowModalLoading, setRowModalLoading] = useState(false);
  const [rowModalError, setRowModalError] = useState("");

  // Delete Row / Delete Table confirm modals
  const [deleteRowTarget, setDeleteRowTarget] = useState(null);
  const [deleteRowLoading, setDeleteRowLoading] = useState(false);
  const [deleteTableTarget, setDeleteTableTarget] = useState(null);
  const [deleteTableLoading, setDeleteTableLoading] = useState(false);

  const tabNames = Object.keys(sheets);
  const hasData = tabNames.length > 0;
  const current = hasData ? sheets[activeTab] : { headers: [], rows: [] };
  const allLocalRows = hasData ? [current.headers, ...current.rows] : [];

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

  const isSavedView = viewMode === "saved" && Boolean(activeSavedTable);
  const savedTotalPages = Math.max(
    1,
    Math.ceil(savedTotalRows / ROWS_PER_PAGE),
  );
  const savedStartIdx = (savedPage - 1) * ROWS_PER_PAGE;

  // Query target driven by Card 02 dropdown
  const isQueryOnSaved = querySource.startsWith("table:");
  const selectedQueryTableId = isQueryOnSaved
    ? Number(querySource.replace("table:", ""))
    : null;
  const selectedQueryTable = isQueryOnSaved
    ? savedTables.find((t) => t.table_id === selectedQueryTableId) || null
    : null;

  const responseType = queryResult?.response_type || "";
  const isSqlOnly = responseType === "sql_only";
  const isDataAndSql = responseType === "data_and_sql";
  const isMysqlResult = responseType === "mysql_result";
  const isGeneralAi = queryResult?.source_mode === "general_ai";
  const showSqlBox =
    (isSqlOnly || isDataAndSql || isMysqlResult) &&
    Boolean(queryResult?.sql_query || queryResult?.sql_hint);

  const resCols = queryResult?.columns || [];
  const resRows = queryResult?.rows || [];
  const totalResPages = Math.max(
    1,
    Math.ceil(resRows.length / RES_ROWS_PER_PAGE),
  );
  const resStart = resPage * RES_ROWS_PER_PAGE;
  const visibleResRows = resRows.slice(resStart, resStart + RES_ROWS_PER_PAGE);

  const exceedsDirectLimit =
    !isQueryOnSaved && hasData && totalRows > DIRECT_AI_MAX_ROWS;
  const saveBtnLabel = hasData
    ? `Save "${shortName(activeTab)}" to Database`
    : "Save to Database";

  function resetQueryState() {
    setQueryError("");
    setQueryResult(null);
    setResPage(0);
    setCopiedSql(false);
  }

  function clearBanners() {
    setError("");
    setSuccessMsg("");
  }

  async function refreshSavedTables() {
    if (!token) return [];
    try {
      const res = await fetch(`${API_BASE_URL}/api/tables`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not load saved tables.");
      }
      const list = data.tables || [];
      setSavedTables(list);
      setUserMysqlDb(data.mysql_db_name || user?.mysql_db_name || "");

      const requestedTableId = searchParams.get("tableId");
      if (
        requestedTableId &&
        requestedTableHandled.current !== requestedTableId
      ) {
        requestedTableHandled.current = requestedTableId;
        const parsedTableId = Number(requestedTableId);
        const requestedTable = list.find(
          (table) => Number(table.table_id) === parsedTableId,
        );
        const nextSearchParams = new URLSearchParams(searchParams);
        nextSearchParams.delete("tableId");
        setSearchParams(nextSearchParams, { replace: true });

        if (Number.isInteger(parsedTableId) && requestedTable) {
          setQuerySource(`table:${requestedTable.table_id}`);
          await loadSavedTableRows(requestedTable.table_id, 1);
        } else {
          setError("The selected saved table is no longer available.");
        }
      }
      return list;
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not load saved tables.");
      return [];
    }
  }

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void refreshSavedTables();
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function loadSavedTableRows(tableId, page = 1) {
    if (!token) return;
    setSavedLoading(true);
    setError("");
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/tables/${tableId}/rows?page=${page}&page_size=${ROWS_PER_PAGE}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not load table rows.");
      }
      setActiveSavedTable(data.table);
      setSavedRows(data.rows || []);
      setSavedPage(data.page || page);
      setSavedTotalRows(data.total_rows || 0);
      setViewMode("saved");
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not open saved table.");
    } finally {
      setSavedLoading(false);
    }
  }

  function handleBackToUpload() {
    clearBanners();
    setViewMode("local");
    setActiveSavedTable(null);
    setSavedRows([]);
    setQuerySource("local");
    resetQueryState();
  }

  function applyLoadedSheets(newSheets, sourceName, type) {
    const firstTab = Object.keys(newSheets)[0];
    setSheets(newSheets);
    setActiveTab(firstTab);
    setFileName(sourceName);
    setSourceType(type);
    setRowPage(0);
    setColPage(0);
    setEditPos(null);
    setViewMode("local");
    setActiveSavedTable(null);
    setQuerySource("local");
    clearBanners();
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
          unmergeAndFillVerticalMerges(sheet);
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

        applyLoadedSheets(loaded, file.name, "upload");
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

    applyLoadedSheets({ Pasted_Data: sheetObj }, "Pasted Data", "paste");
    setPasteText("");
    setPasteError("");
    setPasteOpen(false);
  }

  function switchTab(name) {
    setActiveTab(name);
    setRowPage(0);
    setColPage(0);
    setEditPos(null);
    setQuerySource("local");
    clearBanners();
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
    clearBanners();
    resetQueryState();
  }

  // Open Schema Confirmation modal with smart header-row detection + sample values
  function openSaveModal() {
    if (!hasData) return;
    const autoIdx = detectBestHeaderRow(allLocalRows);
    const { cols, dataRows } = buildSchemaColumns(allLocalRows, autoIdx);
    setSaveTableName(activeTab);
    setSaveHeaderRowIdx(autoIdx);
    setSaveColumns(cols);
    setSaveDataRowsCount(dataRows.length);
    setSaveError("");
    setSaveModalOpen(true);
  }

  function handleHeaderRowChange(nextIdx) {
    const idx = Number(nextIdx);
    const { cols, dataRows } = buildSchemaColumns(allLocalRows, idx);
    setSaveHeaderRowIdx(idx);
    setSaveColumns(cols);
    setSaveDataRowsCount(dataRows.length);
  }

  function updateSchemaCol(idx, field, value) {
    setSaveColumns((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)),
    );
  }

  async function handleConfirmSaveToDb() {
    if (!token) {
      setSaveError("Session expired. Please log in again.");
      return;
    }
    const cleanTable = saveTableName.trim();
    if (!cleanTable) {
      setSaveError("Enter a table name.");
      return;
    }

    const dataRows = allLocalRows
      .slice(saveHeaderRowIdx + 1)
      .filter((r) => !isRowEmpty(r));

    const payload = {
      table_name: cleanTable,
      source_type: sourceType,
      columns: saveColumns.map((c) => ({
        column_name: c.column_name,
        data_type: c.data_type,
        is_nullable: Boolean(c.is_nullable),
      })),
      rows: dataRows,
    };

    setSaveSubmitting(true);
    setSaveError("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/tables/save`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not save table to MySQL.");
      }

      setSaveModalOpen(false);
      clearBanners();
      resetQueryState();
      setSuccessMsg(data.message || "Table saved to MySQL.");
      await refreshSavedTables();
      setQuerySource(`table:${data.table.table_id}`);
      await loadSavedTableRows(data.table.table_id, 1);
    } catch (err) {
      console.error(err);
      setSaveError(err.message || "Failed to save table.");
    } finally {
      setSaveSubmitting(false);
    }
  }

  // Row CRUD modals
  function openAddRowModal() {
    if (!activeSavedTable) return;
    const vals = {};
    activeSavedTable.columns.forEach((col) => {
      vals[col.column_name] = "";
    });
    setRowModal({ mode: "add", rowId: null, values: vals });
    setRowModalError("");
  }

  function openEditRowModal(rowObj) {
    if (!activeSavedTable) return;
    const vals = {};
    activeSavedTable.columns.forEach((col, i) => {
      const v = rowObj.values[i];
      vals[col.column_name] = v === null || v === undefined ? "" : String(v);
    });
    setRowModal({ mode: "edit", rowId: rowObj.row_id, values: vals });
    setRowModalError("");
  }

  async function handleSubmitRowModal() {
    if (!token || !activeSavedTable || !rowModal) return;
    setRowModalLoading(true);
    setRowModalError("");
    try {
      const isEdit = rowModal.mode === "edit";
      const url = isEdit
        ? `${API_BASE_URL}/api/tables/${activeSavedTable.table_id}/rows/${rowModal.rowId}`
        : `${API_BASE_URL}/api/tables/${activeSavedTable.table_id}/rows`;
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ values: rowModal.values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not save row.");
      }

      setRowModal(null);
      setSuccessMsg(isEdit ? "Row updated." : "Row added.");
      await loadSavedTableRows(activeSavedTable.table_id, savedPage);
      await refreshSavedTables();
    } catch (err) {
      setRowModalError(err.message || "Could not save row.");
    } finally {
      setRowModalLoading(false);
    }
  }

  async function handleConfirmDeleteRow() {
    if (!token || !activeSavedTable || !deleteRowTarget) return;
    setDeleteRowLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/tables/${activeSavedTable.table_id}/rows/${deleteRowTarget.row_id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not delete row.");
      }

      setDeleteRowTarget(null);
      setSuccessMsg("Row deleted.");
      const nextPage =
        savedRows.length === 1 && savedPage > 1 ? savedPage - 1 : savedPage;
      await loadSavedTableRows(activeSavedTable.table_id, nextPage);
      await refreshSavedTables();
    } catch (err) {
      setError(err.message || "Could not delete row.");
      setDeleteRowTarget(null);
    } finally {
      setDeleteRowLoading(false);
    }
  }

  async function handleConfirmDeleteTable() {
    if (!token || !deleteTableTarget) return;
    setDeleteTableLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/tables/${deleteTableTarget.table_id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not delete table.");
      }

      const deletedId = deleteTableTarget.table_id;
      setDeleteTableTarget(null);
      setViewMode("local");
      setActiveSavedTable(null);
      setSavedRows([]);
      if (selectedQueryTableId === deletedId) {
        setQuerySource("local");
      }
      resetQueryState();
      clearBanners();
      setSuccessMsg(data.message || "Table deleted.");
      await refreshSavedTables();
    } catch (err) {
      setError(err.message || "Could not delete table.");
      setDeleteTableTarget(null);
    } finally {
      setDeleteTableLoading(false);
    }
  }

  // Run Query: Saved MySQL table, General AI (no file), or Direct AI (unsaved file)
  async function handleRunQuery(qText) {
    const q = qText.trim();
    if (!token) {
      setQueryError("Session expired. Please log in again.");
      return;
    }
    if (!q) {
      setQueryError("Enter a question in plain English first.");
      return;
    }

    if (isQueryOnSaved) {
      if (!selectedQueryTable) {
        setQueryError(
          "Selected table could not be found. Refresh and try again.",
        );
        return;
      }

      setQueryLoading(true);
      setQueryError("");
      setCopiedSql(false);
      try {
        const res = await fetch(`${API_BASE_URL}/api/query/sql`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            table_id: selectedQueryTable.table_id,
            question: q,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "MySQL query failed.");
        }
        setQueryResult(data);
        setResPage(0);
      } catch (err) {
        console.error(err);
        setQueryResult(null);
        setQueryError(
          err.name === "TypeError"
            ? `Cannot reach backend server on ${API_BASE_URL}.`
            : err.message || "MySQL query failed.",
        );
      } finally {
        setQueryLoading(false);
      }
      return;
    }

    if (!hasData) {
      setQueryLoading(true);
      setQueryError("");
      setCopiedSql(false);
      try {
        const res = await fetch(`${API_BASE_URL}/api/query/general`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ question: q }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "AI request failed.");
        }
        setQueryResult(data);
        setResPage(0);
      } catch (err) {
        console.error(err);
        setQueryResult(null);
        setQueryError(
          err.name === "TypeError"
            ? `Cannot reach backend server on ${API_BASE_URL}.`
            : err.message || "AI request failed.",
        );
      } finally {
        setQueryLoading(false);
      }
      return;
    }

    if (exceedsDirectLimit) {
      setQueryError(
        `"${activeTab}" exceeds the ${DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI limit. Save it to MySQL first.`,
      );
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
      setQueryError(
        err.name === "TypeError"
          ? `Cannot reach backend server. Check that FastAPI is running on ${API_BASE_URL}.`
          : err.message || "AI query failed.",
      );
    } finally {
      setQueryLoading(false);
    }
  }

  function handleCopySql() {
    const sqlText = queryResult?.sql_query || queryResult?.sql_hint;
    if (!sqlText || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(sqlText)
      .then(() => {
        setCopiedSql(true);
        setTimeout(() => setCopiedSql(false), 1500);
      })
      .catch(() => {});
  }

  const maxHeaderOption = Math.min(9, Math.max(0, allLocalRows.length - 1));
  const previewSqlTargetDb =
    userMysqlDb || user?.mysql_db_name || "querra_user";
  const previewSqlTargetTbl = sanitizeSqlName(saveTableName, "sheet_table");
  const titleHintDetected = hasData && detectBestHeaderRow(allLocalRows) > 0;

  return (
    <div className="ws-page">
      <div className="ws-container">
        <div className="ws-header">
          <div className="ws-eyebrow">Data Workspace</div>
          <h1 className="ws-title">Workspace</h1>
          <p className="ws-subtitle">
            Import a spreadsheet, save it to MySQL, manage rows, and query in
            plain English.
          </p>
        </div>

        {/* Card 01: Upload Preview OR Saved Table Row Editor */}
        <section className="ws-card">
          {isSavedView ? (
            <>
              <div className="ws-card-head">
                <div className="ws-card-head-left">
                  <div className="ws-step-badge">01</div>
                  <div>
                    <h2 className="ws-card-title">
                      Editing: {activeSavedTable.table_name}
                    </h2>
                    <p className="ws-card-sub">
                      {savedTotalRows.toLocaleString()} rows &middot;{" "}
                      {activeSavedTable.columns.length} columns
                    </p>
                  </div>
                </div>
                <span className="ws-status-pill ws-status-pill-saved">
                  Saved in MySQL
                </span>
              </div>

              <div className="ws-toolbar">
                <div className="ws-toolbar-left">
                  <button
                    type="button"
                    className="ws-btn ws-btn-primary"
                    onClick={openAddRowModal}
                  >
                    + Add Row
                  </button>
                  <button
                    type="button"
                    className="ws-btn ws-btn-outline"
                    disabled={savedLoading}
                    onClick={() =>
                      loadSavedTableRows(activeSavedTable.table_id, savedPage)
                    }
                  >
                    {savedLoading ? "Refreshing..." : "Refresh"}
                  </button>
                  <button
                    type="button"
                    className="ws-btn ws-btn-outline"
                    onClick={handleBackToUpload}
                  >
                    Back to Upload
                  </button>
                </div>

                <button
                  type="button"
                  className="ws-btn ws-btn-ghost"
                  onClick={() => setDeleteTableTarget(activeSavedTable)}
                >
                  Delete Table
                </button>
              </div>

              {error && <div className="ws-notice ws-notice-error">{error}</div>}
              {successMsg && (
                <div className="ws-notice ws-notice-success">{successMsg}</div>
              )}

              <div className="ws-table-scroll">
                <table className="ws-grid">
                  <thead>
                    <tr>
                      <th className="ws-num-col">#</th>
                      {activeSavedTable.columns.map((col) => (
                        <th key={col.column_name}>
                          <div className="ws-cell-text" title={col.column_name}>
                            {col.column_name}
                            <span className="ws-col-type">{col.data_type}</span>
                          </div>
                        </th>
                      ))}
                      <th className="ws-act-col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={activeSavedTable.columns.length + 2}
                          style={{ padding: "24px", textAlign: "center" }}
                        >
                          <span className="ws-muted-inline">
                            No rows in this table yet. Click + Add Row to insert
                            data.
                          </span>
                        </td>
                      </tr>
                    ) : (
                      savedRows.map((rowObj, rIdx) => (
                        <tr key={rowObj.row_id}>
                          <td className="ws-num-col">
                            {savedStartIdx + rIdx + 1}
                          </td>
                          {activeSavedTable.columns.map((col, cIdx) => {
                            const val = rowObj.values[cIdx];
                            const display =
                              val !== null && val !== undefined && val !== ""
                                ? String(val)
                                : "";
                            return (
                              <td key={col.column_name}>
                                <div className="ws-cell-text" title={display}>
                                  {display || "\u00A0"}
                                </div>
                              </td>
                            );
                          })}
                          <td className="ws-act-col">
                            <div className="ws-row-actions">
                              <button
                                type="button"
                                className="ws-pager-btn"
                                onClick={() => openEditRowModal(rowObj)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="ws-pager-btn"
                                style={{ color: "#dc2626" }}
                                onClick={() =>
                                  setDeleteRowTarget({
                                    ...rowObj,
                                    displayNum: savedStartIdx + rIdx + 1,
                                  })
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="ws-table-footer">
                <span className="ws-pager-text">
                  Rows {savedTotalRows > 0 ? savedStartIdx + 1 : 0}–
                  {Math.min(savedStartIdx + ROWS_PER_PAGE, savedTotalRows)} of{" "}
                  {savedTotalRows.toLocaleString()}
                </span>

                {savedTotalPages > 1 && (
                  <div className="ws-pager">
                    <button
                      type="button"
                      className="ws-pager-btn"
                      disabled={savedPage <= 1 || savedLoading}
                      onClick={() =>
                        loadSavedTableRows(activeSavedTable.table_id, 1)
                      }
                    >
                      First
                    </button>
                    <button
                      type="button"
                      className="ws-pager-btn"
                      disabled={savedPage <= 1 || savedLoading}
                      onClick={() =>
                        loadSavedTableRows(
                          activeSavedTable.table_id,
                          savedPage - 1,
                        )
                      }
                    >
                      Prev
                    </button>
                    <span className="ws-pager-text">
                      Page {savedPage} of {savedTotalPages}
                    </span>
                    <button
                      type="button"
                      className="ws-pager-btn"
                      disabled={savedPage >= savedTotalPages || savedLoading}
                      onClick={() =>
                        loadSavedTableRows(
                          activeSavedTable.table_id,
                          savedPage + 1,
                        )
                      }
                    >
                      Next
                    </button>
                    <button
                      type="button"
                      className="ws-pager-btn"
                      disabled={savedPage >= savedTotalPages || savedLoading}
                      onClick={() =>
                        loadSavedTableRows(
                          activeSavedTable.table_id,
                          savedTotalPages,
                        )
                      }
                    >
                      Last
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="ws-card-head">
                <div className="ws-card-head-left">
                  <div className="ws-step-badge">01</div>
                  <div>
                    <h2 className="ws-card-title">Upload &amp; Data Preview</h2>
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
                  onClick={openSaveModal}
                >
                  {saveBtnLabel}
                </button>
              </div>

              {error && <div className="ws-notice ws-notice-error">{error}</div>}
              {successMsg && (
                <div className="ws-notice ws-notice-success">{successMsg}</div>
              )}
              {titleHintDetected && (
                <div className="ws-notice ws-notice-info">
                  Title rows detected above the real headers. When you click{" "}
                  <strong>Save to Database</strong>, the real header row will be
                  auto-selected so column names and data types match properly.
                </div>
              )}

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
                      <span className="ws-preview-title">
                        Spreadsheet preview
                      </span>
                      <span className="ws-preview-meta">
                        {totalRows.toLocaleString()} rows &middot; {totalCols}{" "}
                        columns loaded in browser
                      </span>
                    </div>
                    <span className="ws-status-pill">
                      Unsaved &middot; Local preview
                    </span>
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
                                  setEditPos({
                                    type: "head",
                                    r: -1,
                                    c: realColIdx,
                                  })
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
                                      if (
                                        e.key === "Enter" ||
                                        e.key === "Escape"
                                      ) {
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
                                    className={
                                      isEditing ? "ws-cell-editing" : ""
                                    }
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
                            name === activeTab
                              ? "ws-tab ws-tab-active"
                              : "ws-tab"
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
                            }–${Math.min(
                              rowStart + ROWS_PER_PAGE,
                              totalRows,
                            )} of ${totalRows.toLocaleString()} rows`}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="ws-empty">
                  <p className="ws-empty-title">No spreadsheet loaded yet</p>
                  <p className="ws-empty-sub">
                    Upload an .xlsx, .xls, or .csv file, click Paste Data above,
                    or ask General AI / pick a saved table below.
                  </p>
                </div>
              )}
            </>
          )}
        </section>

        {/* Card 02: Query with AI (General AI with no file, Direct AI, or Saved MySQL table) */}
        <section className="ws-card">
          <div className="ws-card-head">
            <div className="ws-card-head-left">
              <div className="ws-step-badge">02</div>
              <div>
                <h2 className="ws-card-title">Query with AI</h2>
                <p className="ws-card-sub">
                  Pick a table below or ask general SQL/database questions
                  without uploading a file. Add &ldquo;with SQL&rdquo; for both
                  rows and SQL, or &ldquo;only SQL&rdquo; for just the query.
                </p>
              </div>
            </div>
          </div>

          <div className="ws-source-row">
            <label className="ws-source-label" htmlFor="ws-query-source">
              Query Table:
            </label>
            <select
              id="ws-query-source"
              className="ws-source-select"
              value={querySource}
              onChange={(e) => {
                setQuerySource(e.target.value);
                resetQueryState();
              }}
            >
              <option value="local">
                {hasData
                  ? `Current Upload: ${activeTab} (${totalRows.toLocaleString()} rows, unsaved)`
                  : "No file — General AI / SQL Assistant"}
              </option>
              {savedTables.length > 0 && (
                <optgroup label="Saved MySQL Tables">
                  {savedTables.map((tbl) => (
                    <option key={tbl.table_id} value={`table:${tbl.table_id}`}>
                      {tbl.table_name} ({tbl.row_count.toLocaleString()} rows)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {isQueryOnSaved && selectedQueryTable && (
              <button
                type="button"
                className="ws-btn ws-btn-outline ws-btn-sm"
                onClick={() =>
                  loadSavedTableRows(selectedQueryTable.table_id, 1)
                }
              >
                Edit Table Rows
              </button>
            )}
          </div>

          <QueryBar
            onRun={handleRunQuery}
            disabled={
              isQueryOnSaved
                ? !selectedQueryTable
                : hasData && exceedsDirectLimit
            }
            loading={queryLoading}
            placeholder={
              isQueryOnSaved && selectedQueryTable
                ? `Ask anything about "${selectedQueryTable.table_name}" (partial names like "vedang" work)`
                : !hasData
                  ? "Ask Gemini anything (e.g. write a MySQL query, explain JOINs, or convert English to SQL)"
                  : "Ask a question (e.g. show safe students, or add 'and give me sql query also')"
            }
          />

          {isQueryOnSaved && selectedQueryTable ? (
            <div className="ws-banner ws-banner-ready">
              <span>
                Querying saved MySQL table &ldquo;
                {selectedQueryTable.table_name}&rdquo; (
                {selectedQueryTable.row_count.toLocaleString()} rows). Only
                column names and types are sent to AI; partial and
                case-insensitive searches work automatically.
              </span>
            </div>
          ) : !hasData ? (
            <div className="ws-banner ws-banner-muted">
              <span>
                General AI mode is active &mdash; ask SQL questions or convert
                requirements to MySQL queries without uploading a file. Upload a
                sheet above or pick a saved table from the{" "}
                <strong>Query Table</strong> dropdown to query real rows.
              </span>
            </div>
          ) : exceedsDirectLimit ? (
            <div className="ws-banner ws-banner-warn">
              <span>
                <strong>Large dataset detected</strong> (
                {totalRows.toLocaleString()} rows exceeds the{" "}
                {DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI limit). Save
                &ldquo;{activeTab}&rdquo; to the database so AI can convert your
                question to SQL and query MySQL accurately.
              </span>
              <button
                type="button"
                className="ws-btn ws-btn-save"
                onClick={openSaveModal}
              >
                {saveBtnLabel}
              </button>
            </div>
          ) : (
            <div className="ws-banner ws-banner-ready">
              <span>
                &ldquo;{activeTab}&rdquo; has {totalRows.toLocaleString()} rows
                (within the {DIRECT_AI_MAX_ROWS.toLocaleString()}-row direct AI
                limit). Saving to MySQL is optional for this size.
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
              {showSqlBox && (
                <div className="ws-sql-box">
                  <div className="ws-sql-head">
                    <span>
                      {isMysqlResult
                        ? `EXECUTED MYSQL QUERY · ${queryResult.execution_ms} ms`
                        : `SUGGESTED SQL · NOT EXECUTED ON MYSQL · ${queryResult.execution_ms} ms`}
                    </span>
                    <button
                      type="button"
                      className="ws-sql-copy"
                      onClick={handleCopySql}
                    >
                      {copiedSql ? "Copied" : "Copy SQL"}
                    </button>
                  </div>
                  <pre className="ws-sql-code">
                    {queryResult.sql_query || queryResult.sql_hint}
                  </pre>
                </div>
              )}

              {!isSqlOnly && (
                <div className="ws-result-block">
                  <div className="ws-result-head">
                    <span className="ws-result-title">
                      {isGeneralAi ? "AI Response" : "Result"}
                    </span>
                    <span className="ws-pager-text">
                      {isGeneralAi
                        ? `General AI · ${queryResult.execution_ms} ms`
                        : `${resRows.length.toLocaleString()} row${resRows.length === 1 ? "" : "s"}${
                            queryResult.truncated
                              ? ` (showing first ${(queryResult.max_rows || 1000).toLocaleString()})`
                              : ""
                          } · ${queryResult.execution_ms} ms`}
                    </span>
                  </div>

                  {queryResult.summary && (
                    <div
                      className="ws-banner ws-banner-ready"
                      style={{ marginBottom: "12px" }}
                    >
                      <span className="ws-summary-pre">
                        {queryResult.summary}
                      </span>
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
                            {visibleResRows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={resCols.length + 1}
                                  style={{
                                    padding: "20px",
                                    textAlign: "center",
                                  }}
                                >
                                  <span className="ws-muted-inline">
                                    Query returned 0 matching rows.
                                  </span>
                                </td>
                              </tr>
                            ) : (
                              visibleResRows.map((row, rIdx) => (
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
                              ))
                            )}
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
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Modal 1: Save to Database & Schema Confirmation */}
      {saveModalOpen && (
        <div className="ws-modal-backdrop">
          <div className="ws-modal ws-modal-wide">
            <div className="ws-modal-head">
              <h3 className="ws-modal-title">
                Confirm Schema &amp; Save to MySQL
              </h3>
              <button
                type="button"
                className="ws-pager-btn"
                disabled={saveSubmitting}
                onClick={() => setSaveModalOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="ws-modal-body">
              <div className="ws-form-grid">
                <div className="ws-field" style={{ marginBottom: 0 }}>
                  <label className="ws-field-label">Table Name</label>
                  <input
                    type="text"
                    className="ws-input"
                    value={saveTableName}
                    maxLength={100}
                    onChange={(e) => setSaveTableName(e.target.value)}
                  />
                  <span className="ws-sql-ident">
                    MySQL: {previewSqlTargetDb}.{previewSqlTargetTbl}
                  </span>
                </div>

                <div className="ws-field" style={{ marginBottom: 0 }}>
                  <label className="ws-field-label">
                    Header Row (skip title lines if needed)
                  </label>
                  <select
                    className="ws-select"
                    value={saveHeaderRowIdx}
                    onChange={(e) => handleHeaderRowChange(e.target.value)}
                  >
                    {Array.from({ length: maxHeaderOption + 1 }, (_, idx) => {
                      const preview = (allLocalRows[idx] || [])
                        .slice(0, 4)
                        .map((v) => String(v || "").trim())
                        .filter((v) => v !== "" && !/^col_\d+$/i.test(v))
                        .join(" | ");
                      return (
                        <option key={idx} value={idx}>
                          {idx === 0 ? "Row 0 (top row)" : `Row ${idx}`}{" "}
                          {preview ? `— ${shortName(preview, 36)}` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <p className="ws-field-hint" style={{ margin: "0 0 10px" }}>
                Ready to insert{" "}
                <strong>{saveDataRowsCount.toLocaleString()}</strong> data row(s)
                across <strong>{saveColumns.length}</strong> column(s). An
                internal primary key <code>_querra_id</code> is added
                automatically for accurate row edits and deletes.
              </p>

              <div className="ws-schema-wrap">
                <table className="ws-schema-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Column Name</th>
                      <th>Sample Values</th>
                      <th>Data Type</th>
                      <th>Allow NULL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saveColumns.map((col, idx) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>
                          <input
                            type="text"
                            className="ws-input"
                            value={col.column_name}
                            onChange={(e) =>
                              updateSchemaCol(
                                idx,
                                "column_name",
                                e.target.value,
                              )
                            }
                          />
                          <span className="ws-sql-ident">
                            MySQL:{" "}
                            {sanitizeSqlName(
                              col.column_name,
                              `col_${idx + 1}`,
                            )}
                          </span>
                        </td>
                        <td className="ws-sample-cell">{col.sample_preview}</td>
                        <td>
                          <select
                            className="ws-select"
                            value={col.data_type}
                            onChange={(e) =>
                              updateSchemaCol(idx, "data_type", e.target.value)
                            }
                          >
                            {MYSQL_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <label className="ws-check-label">
                            <input
                              type="checkbox"
                              checked={col.is_nullable}
                              onChange={(e) =>
                                updateSchemaCol(
                                  idx,
                                  "is_nullable",
                                  e.target.checked,
                                )
                              }
                            />
                            {col.has_empty ? "Yes (blanks found)" : "Yes"}
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {saveError && (
                <div
                  className="ws-notice ws-notice-error"
                  style={{ marginTop: "12px", marginBottom: 0 }}
                >
                  {saveError}
                </div>
              )}
            </div>

            <div className="ws-modal-foot">
              <button
                type="button"
                className="ws-btn ws-btn-outline"
                disabled={saveSubmitting}
                onClick={() => setSaveModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-save"
                disabled={saveSubmitting}
                onClick={handleConfirmSaveToDb}
              >
                {saveSubmitting ? "Saving..." : "Confirm & Save to MySQL"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Add / Edit Row */}
      {rowModal && activeSavedTable && (
        <div className="ws-modal-backdrop">
          <div className="ws-modal">
            <div className="ws-modal-head">
              <h3 className="ws-modal-title">
                {rowModal.mode === "edit"
                  ? `Edit Row in "${activeSavedTable.table_name}"`
                  : `Add Row to "${activeSavedTable.table_name}"`}
              </h3>
              <button
                type="button"
                className="ws-pager-btn"
                disabled={rowModalLoading}
                onClick={() => setRowModal(null)}
              >
                Close
              </button>
            </div>

            <div className="ws-modal-body">
              {activeSavedTable.columns.map((col) => (
                <div className="ws-field" key={col.column_name}>
                  <label className="ws-field-label">
                    {col.column_name}{" "}
                    <span className="ws-field-hint">
                      ({col.data_type}
                      {col.is_nullable ? ", optional" : ", required"})
                    </span>
                  </label>
                  <input
                    type="text"
                    className="ws-input"
                    value={rowModal.values[col.column_name] ?? ""}
                    onChange={(e) =>
                      setRowModal((prev) => ({
                        ...prev,
                        values: {
                          ...prev.values,
                          [col.column_name]: e.target.value,
                        },
                      }))
                    }
                  />
                </div>
              ))}

              {rowModalError && (
                <div
                  className="ws-notice ws-notice-error"
                  style={{ marginBottom: 0 }}
                >
                  {rowModalError}
                </div>
              )}
            </div>

            <div className="ws-modal-foot">
              <button
                type="button"
                className="ws-btn ws-btn-outline"
                disabled={rowModalLoading}
                onClick={() => setRowModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-primary"
                disabled={rowModalLoading}
                onClick={handleSubmitRowModal}
              >
                {rowModalLoading
                  ? "Saving..."
                  : rowModal.mode === "edit"
                    ? "Save Changes"
                    : "Add Row"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Delete Row Confirmation */}
      {deleteRowTarget && activeSavedTable && (
        <div className="ws-modal-backdrop">
          <div className="ws-modal">
            <div className="ws-modal-head">
              <h3 className="ws-modal-title">Confirm Row Deletion</h3>
              <button
                type="button"
                className="ws-pager-btn"
                disabled={deleteRowLoading}
                onClick={() => setDeleteRowTarget(null)}
              >
                Close
              </button>
            </div>

            <div className="ws-modal-body">
              <p style={{ margin: 0, fontSize: "13px" }}>
                Permanently delete row #{deleteRowTarget.displayNum} from{" "}
                <strong>{activeSavedTable.table_name}</strong>?
              </p>
              <div className="ws-confirm-preview">
                {activeSavedTable.columns
                  .slice(0, 3)
                  .map(
                    (col, i) =>
                      `${col.column_name}: ${deleteRowTarget.values[i] ?? "—"}`,
                  )
                  .join("  |  ")}
              </div>
            </div>

            <div className="ws-modal-foot">
              <button
                type="button"
                className="ws-btn ws-btn-outline"
                disabled={deleteRowLoading}
                onClick={() => setDeleteRowTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-danger"
                disabled={deleteRowLoading}
                onClick={handleConfirmDeleteRow}
              >
                {deleteRowLoading ? "Deleting..." : "Delete Row"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Delete Saved Table Confirmation */}
      {deleteTableTarget && (
        <div className="ws-modal-backdrop">
          <div className="ws-modal">
            <div className="ws-modal-head">
              <h3 className="ws-modal-title">Confirm Table Deletion</h3>
              <button
                type="button"
                className="ws-pager-btn"
                disabled={deleteTableLoading}
                onClick={() => setDeleteTableTarget(null)}
              >
                Close
              </button>
            </div>

            <div className="ws-modal-body">
              <div className="ws-danger-box" style={{ marginBottom: 0 }}>
                Deleting <strong>{deleteTableTarget.table_name}</strong> will
                permanently drop the table and its{" "}
                <strong>
                  {(
                    (activeSavedTable?.table_id === deleteTableTarget.table_id
                      ? savedTotalRows
                      : deleteTableTarget.row_count) || 0
                  ).toLocaleString()}
                </strong>{" "}
                row(s) from MySQL. Past query history remains logged for the
                Dashboard, with re-run disabled.
              </div>
            </div>

            <div className="ws-modal-foot">
              <button
                type="button"
                className="ws-btn ws-btn-outline"
                disabled={deleteTableLoading}
                onClick={() => setDeleteTableTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ws-btn ws-btn-danger"
                disabled={deleteTableLoading}
                onClick={handleConfirmDeleteTable}
              >
                {deleteTableLoading ? "Deleting..." : "Delete Table"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
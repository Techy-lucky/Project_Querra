import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppNavbar from "../components/AppNavbar";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/apiClient";

function formatDate(value) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function formatCell(value) {
  if (value === null || value === undefined) {
    return "NULL";
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function getRerunDisabledReason(entry) {
  const mode = String(entry.mode || "").toLowerCase();
  const targetName = String(entry.target_name || "").toLowerCase();
  if (mode === "general_ai" || targetName === "general_ai") {
    return "General AI queries cannot be re-run against a saved table.";
  }
  if (entry.mode !== "mysql") {
    return "Re-run is available only for saved MySQL queries.";
  }
  if (entry.table_id === null || entry.table_id === undefined) {
    return "The saved table was deleted, so this query cannot be re-run.";
  }
  if (!String(entry.generated_sql || "").trim()) {
    return "No generated SQL is available to re-run.";
  }
  return "";
}

function DashboardPage() {
  const { token } = useAuth();
  const [summary, setSummary] = useState(null);
  const [tables, setTables] = useState([]);
  const [history, setHistory] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [tablesError, setTablesError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [actionError, setActionError] = useState("");
  const [tableToDelete, setTableToDelete] = useState(null);
  const [deletingTableId, setDeletingTableId] = useState(null);
  const [copyError, setCopyError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [rerunningHistoryId, setRerunningHistoryId] = useState(null);
  const [rerunState, setRerunState] = useState(null);

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    let cancelled = false;
    async function loadDashboard() {
      const results = await Promise.allSettled([
        apiRequest("/api/dashboard/summary", { token }),
        apiRequest("/api/tables", { token }),
        apiRequest("/api/query/history?limit=20", { token }),
      ]);
      if (cancelled) {
        return;
      }

      const [summaryResult, tablesResult, historyResult] = results;
      if (summaryResult.status === "fulfilled") {
        setSummary(summaryResult.value);
      } else {
        setSummaryError(summaryResult.reason.message);
      }
      setSummaryLoading(false);

      if (tablesResult.status === "fulfilled") {
        setTables(tablesResult.value.tables || []);
      } else {
        setTablesError(tablesResult.reason.message);
      }
      setTablesLoading(false);

      if (historyResult.status === "fulfilled") {
        setHistory(historyResult.value.history || []);
      } else {
        setHistoryError(historyResult.reason.message);
      }
      setHistoryLoading(false);
    }

    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const databaseId = summary?.active_database?.db_id;
  const visibleTables = databaseId
    ? tables.filter((table) => table.db_id === databaseId)
    : tables;

  async function copyText(text, key) {
    setCopyError("");
    if (!navigator.clipboard?.writeText) {
      setCopyError("Clipboard access is unavailable in this browser.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
    } catch {
      setCopyError("Could not copy the SQL. Please try again.");
    }
  }

  async function deleteTable() {
    if (!tableToDelete || !token) {
      return;
    }
    const deletedTable = tableToDelete;
    setDeletingTableId(deletedTable.table_id);
    setActionError("");
    setTablesError("");
    setSummaryError("");
    try {
      await apiRequest(`/api/tables/${deletedTable.table_id}`, {
        method: "DELETE",
        token,
      });
      setTableToDelete(null);
      setTables((currentTables) =>
        currentTables.filter(
          (table) => table.table_id !== deletedTable.table_id,
        ),
      );
      setHistory((currentHistory) =>
        currentHistory.map((entry) =>
          entry.table_id === deletedTable.table_id
            ? { ...entry, table_id: null }
            : entry,
        ),
      );

      setSummaryLoading(true);
      setTablesLoading(true);
      const [summaryResult, tablesResult] = await Promise.allSettled([
        apiRequest("/api/dashboard/summary", { token }),
        apiRequest("/api/tables", { token }),
      ]);
      if (summaryResult.status === "fulfilled") {
        setSummary(summaryResult.value);
      } else {
        setSummaryError(
          `Table deleted, but the summary could not be refreshed: ${summaryResult.reason.message}`,
        );
      }
      if (tablesResult.status === "fulfilled") {
        setTables(tablesResult.value.tables || []);
      } else {
        setTablesError(
          `Table deleted, but the table list could not be refreshed: ${tablesResult.reason.message}`,
        );
      }
      setSummaryLoading(false);
      setTablesLoading(false);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setDeletingTableId(null);
    }
  }

  async function rerunQuery(entry) {
    if (!token || getRerunDisabledReason(entry)) {
      return;
    }
    setRerunningHistoryId(entry.history_id);
    setRerunState({
      historyId: entry.history_id,
      loading: true,
      result: null,
      error: "",
    });
    try {
      const result = await apiRequest(
        `/api/query/history/${entry.history_id}/rerun`,
        { method: "POST", token },
      );
      setRerunState({
        historyId: entry.history_id,
        loading: false,
        result,
        error: "",
      });
    } catch (error) {
      setRerunState({
        historyId: entry.history_id,
        loading: false,
        result: null,
        error: error.message,
      });
    } finally {
      setRerunningHistoryId(null);
    }
  }

  const activeDatabaseName = summaryLoading
    ? "Loading..."
    : summaryError
      ? "Unavailable"
      : summary?.active_database?.db_name || "No database available";
  const rerunColumns = (rerunState?.result?.columns || [])
    .map((column, index) => ({ column, index }))
    .filter(
      ({ column }) => String(column).trim().toLowerCase() !== "_querra_id",
    );

  return (
    <div className="app-page">
      <AppNavbar />
      <main className="app-container">
        <div className="dash-header-row user-dashboard-heading">
          <div>
            <p className="app-eyebrow">Your workspace</p>
            <h1 className="app-title">User Dashboard</h1>
            <p className="app-subtitle">
              A quick view of your personal database, saved tables, and recent
              queries.
            </p>
          </div>
          <span className="user-dashboard-tag">Personal workspace</span>
        </div>

        {summaryError && (
          <p className="user-dashboard-error" role="alert">
            Could not load dashboard summary: {summaryError}
          </p>
        )}

        <section className="dash-stats-grid" aria-label="Workspace summary">
          <article className="dash-stat-card">
            <p className="dash-stat-label">Active Database</p>
            <p className="dash-stat-value user-dashboard-db-value">
              {summaryLoading ? "Loading..." : activeDatabaseName}
            </p>
            <span className="user-dashboard-pill user-dashboard-db-pill">
              Read only
            </span>
          </article>
          <article className="dash-stat-card">
            <p className="dash-stat-label">Saved Tables</p>
            <p className="dash-stat-value">
              {summaryLoading
                ? "..."
                : summaryError
                  ? "—"
                  : formatNumber(summary?.saved_tables_count)}
            </p>
            <p className="dash-stat-note">Tables in your personal database</p>
          </article>
          <article className="dash-stat-card">
            <p className="dash-stat-label">Total Rows Stored</p>
            <p className="dash-stat-value">
              {summaryLoading
                ? "..."
                : summaryError
                  ? "—"
                  : formatNumber(summary?.total_rows_stored)}
            </p>
            <p className="dash-stat-note">Across your saved tables</p>
          </article>
          <article className="dash-stat-card">
            <p className="dash-stat-label">Total Queries Executed</p>
            <p className="dash-stat-value">
              {summaryLoading
                ? "..."
                : summaryError
                  ? "—"
                  : formatNumber(summary?.total_queries_executed)}
            </p>
            <p className="dash-stat-note">Successful workspace queries</p>
          </article>
        </section>

        <section className="dash-panel" aria-labelledby="user-database-heading">
          <div className="dash-panel-header">
            <div>
              <h2 className="dash-panel-title" id="user-database-heading">
                My Database &amp; Saved Tables
              </h2>
              <p className="dash-panel-sub">
                Your personal database is managed by Querra and cannot be
                renamed here.
              </p>
            </div>
            <span className="user-dashboard-pill user-dashboard-db-pill">
              {activeDatabaseName}
            </span>
          </div>

          {actionError && (
            <p className="user-dashboard-error" role="alert">
              {actionError}
            </p>
          )}
          {tablesError && (
            <p className="user-dashboard-error" role="alert">
              Could not load saved tables: {tablesError}
            </p>
          )}

          {tablesLoading ? (
            <div className="user-dashboard-empty">Loading saved tables...</div>
          ) : tablesError ? (
            <div className="user-dashboard-empty">
              Saved tables are unavailable until the request succeeds.
            </div>
          ) : visibleTables.length ? (
            <div className="user-dashboard-table-list">
              {visibleTables.map((table) => {
                const columns = Array.isArray(table.columns)
                  ? table.columns
                  : [];
                const columnSummary = columns.length
                  ? columns
                      .slice(0, 6)
                      .map(
                        (column) =>
                          `${column.column_name} (${column.data_type})`,
                      )
                      .join(" · ")
                  : "No column metadata available.";
                return (
                  <article
                    className="user-dashboard-table-card"
                    key={table.table_id}
                  >
                    <div className="user-dashboard-table-main">
                      <div className="user-dashboard-table-title-row">
                        <h3>{table.table_name}</h3>
                        <span className="user-dashboard-pill user-dashboard-table-pill">
                          Table
                        </span>
                      </div>
                      <p className="user-dashboard-table-meta">
                        <span>{formatNumber(table.row_count)} rows</span>
                        <span>{columns.length} columns</span>
                        <span>{table.source_type || "saved"}</span>
                      </p>
                      <p className="user-dashboard-column-summary">
                        {columnSummary}
                        {columns.length > 6
                          ? ` · +${columns.length - 6} more`
                          : ""}
                      </p>
                    </div>
                    <div className="user-dashboard-table-actions">
                      <Link
                        className="dash-secondary-btn"
                        to={`/workspace?tableId=${encodeURIComponent(
                          table.table_id,
                        )}`}
                        title={`Open ${table.table_name} in Workspace`}
                      >
                        Open in Workspace
                      </Link>
                      <button
                        className="user-dashboard-delete-btn"
                        type="button"
                        onClick={() => {
                          setActionError("");
                          setTableToDelete(table);
                        }}
                        disabled={deletingTableId === table.table_id}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="user-dashboard-empty">
              <h3>No saved tables yet</h3>
              <p>
                Save a spreadsheet in Workspace and it will appear here.
              </p>
              <Link className="dash-secondary-btn" to="/workspace">
                Open Workspace
              </Link>
            </div>
          )}
        </section>

        <section className="dash-panel" aria-labelledby="query-history-heading">
          <div className="dash-panel-header">
            <div>
              <h2 className="dash-panel-title" id="query-history-heading">
                Query History
              </h2>
              <p className="dash-panel-sub">
                Your 20 most recent queries. Saved MySQL queries can be re-run
                without using AI.
              </p>
            </div>
            <span className="user-dashboard-pill user-dashboard-db-pill">
              Recent activity
            </span>
          </div>

          {historyError && (
            <p className="user-dashboard-error" role="alert">
              Could not load query history: {historyError}
            </p>
          )}
          {copyError && (
            <p className="user-dashboard-error" role="alert">
              {copyError}
            </p>
          )}

          <div className="user-dashboard-history-scroll">
            <table className="user-dashboard-history-table">
              <thead>
                <tr>
                  <th scope="col">Prompt</th>
                  <th scope="col">Target</th>
                  <th scope="col">Mode</th>
                  <th scope="col">Generated SQL</th>
                  <th scope="col">Rows</th>
                  <th scope="col">Time</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {historyLoading ? (
                  <tr>
                    <td className="user-dashboard-table-empty" colSpan="9">
                      Loading query history...
                    </td>
                  </tr>
                ) : historyError ? (
                  <tr>
                    <td className="user-dashboard-table-empty" colSpan="9">
                      Query history is unavailable until the request succeeds.
                    </td>
                  </tr>
                ) : history.length ? (
                  history.map((entry) => {
                    const disabledReason = getRerunDisabledReason(entry);
                    const rerunDisabled = Boolean(disabledReason);
                    const sqlKey = `history-${entry.history_id}`;
                    return (
                      <tr key={entry.history_id}>
                        <td className="user-dashboard-prompt-cell">
                          {entry.prompt_text || "—"}
                        </td>
                        <td>
                          <span className="user-dashboard-pill user-dashboard-table-pill">
                            {entry.target_name || "—"}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`user-dashboard-mode-pill mode-${String(
                              entry.mode || "unknown",
                            ).toLowerCase()}`}
                          >
                            {entry.mode || "unknown"}
                          </span>
                        </td>
                        <td>
                          {entry.generated_sql ? (
                            <details className="user-dashboard-sql-details">
                              <summary>View SQL</summary>
                              <div className="user-dashboard-sql-content">
                                <pre>{entry.generated_sql}</pre>
                                <button
                                  type="button"
                                  className="user-dashboard-copy-btn"
                                  onClick={() =>
                                    copyText(entry.generated_sql, sqlKey)
                                  }
                                >
                                  {copiedKey === sqlKey ? "Copied" : "Copy SQL"}
                                </button>
                              </div>
                            </details>
                          ) : (
                            <span className="user-dashboard-muted">—</span>
                          )}
                        </td>
                        <td>{formatNumber(entry.row_count)}</td>
                        <td>{formatNumber(entry.execution_ms)} ms</td>
                        <td>
                          <span
                            className={`user-dashboard-status-pill ${
                              entry.status === "success"
                                ? "is-success"
                                : "is-error"
                            }`}
                          >
                            {entry.status || "unknown"}
                          </span>
                          {entry.status === "error" && entry.error_message && (
                            <p className="user-dashboard-error-detail">
                              {entry.error_message}
                            </p>
                          )}
                        </td>
                        <td>{formatDate(entry.created_at)}</td>
                        <td>
                          <button
                            className="user-dashboard-rerun-btn"
                            type="button"
                            onClick={() => rerunQuery(entry)}
                            disabled={
                              rerunDisabled || rerunningHistoryId !== null
                            }
                            title={
                              disabledReason ||
                              "Re-run this saved query without AI tokens."
                            }
                          >
                            {rerunningHistoryId === entry.history_id
                              ? "Running..."
                              : "Re-run"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="user-dashboard-table-empty" colSpan="9">
                      No query history yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {tableToDelete && (
        <div
          className="user-dashboard-modal-backdrop"
          role="presentation"
          onClick={() => {
            if (deletingTableId === null) {
              setTableToDelete(null);
            }
          }}
        >
          <section
            className="user-dashboard-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-table-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="delete-table-title">Delete saved table?</h2>
            <p>
              This permanently deletes <strong>{tableToDelete.table_name}</strong>{" "}
              and its stored rows.
            </p>
            {actionError && (
              <p className="user-dashboard-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="user-dashboard-modal-actions">
              <button
                type="button"
                className="dash-secondary-btn"
                onClick={() => setTableToDelete(null)}
                disabled={deletingTableId !== null}
              >
                Cancel
              </button>
              <button
                type="button"
                className="user-dashboard-delete-btn"
                onClick={deleteTable}
                disabled={deletingTableId !== null}
              >
                {deletingTableId !== null ? "Deleting..." : "Delete table"}
              </button>
            </div>
          </section>
        </div>
      )}

      {rerunState && (
        <div className="user-dashboard-modal-backdrop">
          <section
            className="user-dashboard-modal user-dashboard-result-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rerun-result-title"
          >
            <div className="user-dashboard-result-header">
              <div>
                <p className="app-eyebrow">Saved MySQL query</p>
                <h2 id="rerun-result-title">Re-run Result</h2>
              </div>
              <button
                type="button"
                className="user-dashboard-modal-close"
                onClick={() => setRerunState(null)}
                disabled={rerunState.loading}
                aria-label="Close result"
              >
                ×
              </button>
            </div>
            {rerunState.loading ? (
              <p className="user-dashboard-empty">Re-running saved SQL...</p>
            ) : rerunState.error ? (
              <p className="user-dashboard-error" role="alert">
                {rerunState.error}
              </p>
            ) : (
              <>
                <div className="user-dashboard-result-meta">
                  <span>
                    Execution time:{" "}
                    <strong>
                      {formatNumber(rerunState.result.execution_ms)} ms
                    </strong>
                  </span>
                  <span>
                    Rows: <strong>{formatNumber(rerunState.result.row_count)}</strong>
                  </span>
                </div>
                {rerunState.result.truncated && (
                  <p className="user-dashboard-truncation" role="status">
                    Results are truncated to the first 10,000 rows.
                  </p>
                )}
                <div className="user-dashboard-result-sql">
                  <div className="user-dashboard-sql-heading">
                    <strong>Executed SQL</strong>
                    <button
                      type="button"
                      className="user-dashboard-copy-btn"
                      onClick={() =>
                        copyText(
                          rerunState.result.sql_query,
                          `rerun-${rerunState.historyId}`,
                        )
                      }
                    >
                      {copiedKey === `rerun-${rerunState.historyId}`
                        ? "Copied"
                        : "Copy SQL"}
                    </button>
                  </div>
                  <pre>{rerunState.result.sql_query}</pre>
                </div>
                {copyError && (
                  <p className="user-dashboard-error" role="alert">
                    {copyError}
                  </p>
                )}
                <div className="user-dashboard-result-table-scroll">
                  <table className="user-dashboard-history-table user-dashboard-result-table">
                    <thead>
                      <tr>
                        {rerunColumns.map(({ column, index }) => (
                          <th key={`${column}-${index}`} scope="col">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rerunState.result.rows?.length ? (
                        rerunState.result.rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {rerunColumns.map(({ index, column }) => (
                              <td key={`${column}-${index}`}>
                                {formatCell(row[index])}
                              </td>
                            ))}
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            className="user-dashboard-table-empty"
                            colSpan={Math.max(rerunColumns.length, 1)}
                          >
                            No rows returned.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default DashboardPage;
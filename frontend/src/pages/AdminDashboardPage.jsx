import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { apiRequest } from "../utils/apiClient";
import { useAdminKey } from "../context/AdminKeyContext";
import "../CSS/adminDashboard.css";

function getAdminToken() {
  try {
    return window.localStorage.getItem("querra-admin-token");
  } catch {
    return null;
  }
}

function formatDate(value) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function isLandingVisible(value) {
  return value === true || value === 1;
}

function StatIcon({ name }) {
  const commonProps = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
  };

  if (name === "users") {
    return (
      <svg {...commonProps}>
        <path d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="10" cy="7" r="4" />
        <path d="M20 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }
  if (name === "blocked") {
    return (
      <svg {...commonProps}>
        <circle cx="12" cy="12" r="9" />
        <path d="M5.6 5.6l12.8 12.8" />
      </svg>
    );
  }
  if (name === "queries") {
    return (
      <svg {...commonProps}>
        <path d="M8 5L3 12l5 7M16 5l5 7-5 7M14 4l-4 16" />
      </svg>
    );
  }
  return (
    <svg
      {...commonProps}
      fill="currentColor"
      stroke="none"
      viewBox="0 0 20 20"
    >
      <path d="M9.05 2.93c.3-.92 1.6-.92 1.9 0l1.29 3.97a1 1 0 00.95.69h4.17c.97 0 1.37 1.24.59 1.81l-3.38 2.45a1 1 0 00-.36 1.12l1.29 3.97c.3.92-.76 1.69-1.54 1.12l-3.38-2.45a1 1 0 00-1.17 0l-3.38 2.45c-.78.57-1.84-.2-1.54-1.12l1.29-3.97a1 1 0 00-.36-1.12L2.04 9.4c-.78-.57-.38-1.81.59-1.81H6.8a1 1 0 00.95-.69l1.3-3.97z" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

function StarRating({ rating }) {
  return (
    <div className="admin-feedback-stars" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <svg
          key={index}
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill={index < rating ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
          className={index < rating ? "is-filled" : "is-empty"}
        >
          <path d="m10 1.8 2.48 5.03 5.55.8-4.02 3.92.95 5.53L10 14.47l-4.96 2.61.95-5.53L1.97 7.63l5.55-.8L10 1.8z" />
        </svg>
      ))}
    </div>
  );
}

function AdminDashboardPage() {
  const navigate = useNavigate();
  const { clearAdminKey } = useAdminKey();
  const overviewRef = useRef(null);
  const usersRef = useRef(null);
  const feedbackRef = useRef(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [adminToken] = useState(getAdminToken);
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [search, setSearch] = useState("");
  const [statsLoading, setStatsLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(true);
  const [feedbackLoading, setFeedbackLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [usersError, setUsersError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [userActionError, setUserActionError] = useState("");
  const [feedbackActionError, setFeedbackActionError] = useState("");
  const [pendingAction, setPendingAction] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    if (!adminToken) {
      return undefined;
    }

    let cancelled = false;
    async function loadOverviewData() {
      setStatsLoading(true);
      setFeedbackLoading(true);
      setStatsError("");
      setFeedbackError("");

      const [statsResult, feedbackResult] = await Promise.allSettled([
        apiRequest("/api/admin/stats", { token: adminToken }),
        apiRequest("/api/admin/feedback", { token: adminToken }),
      ]);
      if (cancelled) {
        return;
      }

      if (statsResult.status === "fulfilled") {
        setStats(statsResult.value);
      } else {
        setStatsError(statsResult.reason.message);
      }
      setStatsLoading(false);

      if (feedbackResult.status === "fulfilled") {
        setFeedback(feedbackResult.value.feedback || []);
      } else {
        setFeedbackError(feedbackResult.reason.message);
      }
      setFeedbackLoading(false);
    }

    void loadOverviewData();
    return () => {
      cancelled = true;
    };
  }, [adminToken]);

  useEffect(() => {
    if (!adminToken) {
      return undefined;
    }

    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      setUsersLoading(true);
      setUsersError("");
      try {
        const query = search.trim();
        const endpoint = query
          ? `/api/admin/users?search=${encodeURIComponent(query)}`
          : "/api/admin/users";
        const result = await apiRequest(endpoint, { token: adminToken });
        if (!cancelled) {
          setUsers(result.users || []);
        }
      } catch (error) {
        if (!cancelled) {
          setUsersError(error.message);
        }
      } finally {
        if (!cancelled) {
          setUsersLoading(false);
        }
      }
    }, search.trim() ? 250 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [adminToken, search]);

  function handleLogout() {
    try {
      window.localStorage.removeItem("querra-admin-token");
      clearAdminKey();
      navigate("/admin/login", { replace: true });
    } catch {
      setLogoutError("Unable to clear the admin session in this browser.");
    }
  }

  function navigateToSection(section) {
    setActiveTab(section);
    const sectionRefs = {
      overview: overviewRef,
      users: usersRef,
      feedback: feedbackRef,
    };
    if (section === "overview") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    sectionRefs[section].current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function updateUserStatus(user) {
    const nextStatus = user.status === "blocked" ? "active" : "blocked";
    const actionKey = `user-${user.user_id}`;
    setPendingAction(actionKey);
    setUserActionError("");
    try {
      const result = await apiRequest(
        `/api/admin/users/${user.user_id}/status`,
        {
          method: "PATCH",
          body: { status: nextStatus },
          token: adminToken,
        },
      );
      setUsers((currentUsers) =>
        currentUsers.map((currentUser) =>
          currentUser.user_id === user.user_id
            ? { ...currentUser, status: result.status }
            : currentUser,
        ),
      );
      setStats((currentStats) =>
        currentStats
          ? {
              ...currentStats,
              blocked_users: Math.max(
                0,
                Number(currentStats.blocked_users || 0) +
                  (nextStatus === "blocked" ? 1 : -1),
              ),
            }
          : currentStats,
      );
    } catch (error) {
      setUserActionError(error.message);
    } finally {
      setPendingAction("");
    }
  }

  async function updateFeedbackVisibility(item) {
    const nextVisibility = !isLandingVisible(item.show_on_landing);
    const actionKey = `feedback-${item.feedback_id}`;
    setPendingAction(actionKey);
    setFeedbackActionError("");
    try {
      const result = await apiRequest(
        `/api/admin/feedback/${item.feedback_id}/visibility`,
        {
          method: "PATCH",
          body: { show_on_landing: nextVisibility },
          token: adminToken,
        },
      );
      setFeedback((currentFeedback) =>
        currentFeedback.map((currentItem) =>
          currentItem.feedback_id === item.feedback_id
            ? { ...currentItem, show_on_landing: result.show_on_landing }
            : currentItem,
        ),
      );
    } catch (error) {
      setFeedbackActionError(error.message);
    } finally {
      setPendingAction("");
    }
  }

  if (!adminToken) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <div className="admin-dashboard-page">
      <header className="admin-dashboard-topbar">
        <div className="admin-dashboard-topbar-inner">
          <Link
            to="/admin/dashboard"
            className="admin-dashboard-brand"
            aria-label="Querra Admin dashboard"
          >
            <Logo />
            <span className="admin-dashboard-brand-label">Admin</span>
          </Link>

          <nav className="admin-dashboard-tabs" aria-label="Admin dashboard">
            {["overview", "users", "feedback"].map((section) => (
              <button
                key={section}
                type="button"
                className={`admin-dashboard-tab ${
                  activeTab === section ? "is-active" : ""
                }`}
                onClick={() => navigateToSection(section)}
                aria-current={activeTab === section ? "page" : undefined}
              >
                {section[0].toUpperCase() + section.slice(1)}
              </button>
            ))}
          </nav>

          <div className="admin-dashboard-actions">
            <ThemeToggle />
            <button
              type="button"
              className="admin-logout-button"
              onClick={handleLogout}
            >
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="admin-dashboard-content" ref={overviewRef}>
        <section className="admin-dashboard-heading">
          <p className="admin-dashboard-eyebrow">ADMIN PORTAL</p>
          <h1>Admin Dashboard</h1>
          <p className="admin-dashboard-subtitle">
            Manage user access and choose which feedback appears on the landing
            page.
          </p>
        </section>

        {logoutError && (
          <p className="admin-dashboard-error" role="alert">
            {logoutError}
          </p>
        )}

        <section className="admin-stats-grid" aria-label="Overview statistics">
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Total Users</span>
              <span className="admin-stat-icon is-blue">
                <StatIcon name="users" />
              </span>
            </div>
            <strong>
              {statsLoading
                ? "..."
                : statsError
                  ? "—"
                  : Number(stats?.total_users || 0).toLocaleString()}
            </strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Blocked Users</span>
              <span className="admin-stat-icon is-slate">
                <StatIcon name="blocked" />
              </span>
            </div>
            <strong>
              {statsLoading
                ? "..."
                : statsError
                  ? "—"
                  : Number(stats?.blocked_users || 0).toLocaleString()}
            </strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Total Queries Executed</span>
              <span className="admin-stat-icon is-green">
                <StatIcon name="queries" />
              </span>
            </div>
            <strong>
              {statsLoading
                ? "..."
                : statsError
                  ? "—"
                  : Number(stats?.total_queries_executed || 0).toLocaleString()}
            </strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Average Rating</span>
              <span className="admin-stat-icon is-yellow">
                <StatIcon name="star" />
              </span>
            </div>
            <strong>
              {statsLoading
                ? "..."
                : statsError
                  ? "—"
                  : `${Number(stats?.average_rating || 0).toFixed(1)} / 5`}
            </strong>
          </article>
        </section>
        {statsError && (
          <p className="admin-dashboard-error" role="alert">
            Could not load dashboard statistics: {statsError}
          </p>
        )}

        <section
          className="admin-dashboard-card"
          ref={usersRef}
          aria-labelledby="admin-users-heading"
        >
          <div className="admin-dashboard-card-header">
            <div>
              <h2 id="admin-users-heading">Manage Users</h2>
              <p>Review accounts and control access to Querra.</p>
            </div>
            <label className="admin-user-search">
              <SearchIcon />
              <span className="sr-only">Search users</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, username, or email"
              />
            </label>
          </div>

          {usersError && (
            <p className="admin-dashboard-error" role="alert">
              Could not load users: {usersError}
            </p>
          )}
          {userActionError && (
            <p className="admin-dashboard-error" role="alert">
              {userActionError}
            </p>
          )}

          <div className="admin-table-scroll">
            <table className="admin-dashboard-table admin-users-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">@username</th>
                  <th scope="col">Email</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {usersLoading ? (
                  <tr>
                    <td className="admin-table-empty" colSpan="6">
                      Loading users...
                    </td>
                  </tr>
                ) : usersError ? (
                  <tr>
                    <td className="admin-table-empty" colSpan="6">
                      Users are unavailable until the request succeeds.
                    </td>
                  </tr>
                ) : users.length > 0 ? (
                  users.map((user) => {
                    const blocked = user.status === "blocked";
                    const actionKey = `user-${user.user_id}`;
                    return (
                      <tr key={user.user_id}>
                        <td className="admin-user-name">{user.full_name}</td>
                        <td className="admin-user-username">
                          @{user.username}
                        </td>
                        <td>{user.email}</td>
                        <td>{formatDate(user.created_at)}</td>
                        <td>
                          <span
                            className={`admin-status-pill ${
                              blocked ? "is-blocked" : "is-active"
                            }`}
                          >
                            {blocked ? "Blocked" : "Active"}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`admin-user-action ${
                              blocked ? "is-unblock" : "is-block"
                            }`}
                            onClick={() => updateUserStatus(user)}
                            disabled={Boolean(pendingAction)}
                          >
                            {pendingAction === actionKey
                              ? "Saving..."
                              : blocked
                                ? "Unblock"
                                : "Block"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="admin-table-empty" colSpan="6">
                      {search.trim()
                        ? "No users match your search."
                        : "No users found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section
          className="admin-dashboard-card admin-feedback-card"
          ref={feedbackRef}
          aria-labelledby="admin-feedback-heading"
        >
          <div className="admin-dashboard-card-header">
            <div>
              <h2 id="admin-feedback-heading">Submitted Feedback</h2>
              <p>
                Only approved reviews with permission appear on the landing
                page.
              </p>
            </div>
            <span className="admin-visibility-badge">
              <span aria-hidden="true" />
              Landing page visibility
            </span>
          </div>

          {feedbackError && (
            <p className="admin-dashboard-error" role="alert">
              Could not load feedback: {feedbackError}
            </p>
          )}
          {feedbackActionError && (
            <p className="admin-dashboard-error" role="alert">
              {feedbackActionError}
            </p>
          )}

          <div className="admin-table-scroll">
            <table className="admin-dashboard-table admin-feedback-table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Stars</th>
                  <th scope="col">Message</th>
                  <th scope="col">Date</th>
                  <th scope="col">Show on Landing Page</th>
                </tr>
              </thead>
              <tbody>
                {feedbackLoading ? (
                  <tr>
                    <td className="admin-table-empty" colSpan="5">
                      Loading feedback...
                    </td>
                  </tr>
                ) : feedbackError ? (
                  <tr>
                    <td className="admin-table-empty" colSpan="5">
                      Feedback is unavailable until the request succeeds.
                    </td>
                  </tr>
                ) : feedback.length > 0 ? (
                  feedback.map((item) => {
                    const visible = isLandingVisible(item.show_on_landing);
                    const actionKey = `feedback-${item.feedback_id}`;
                    return (
                      <tr key={item.feedback_id}>
                        <td className="admin-user-name">
                          {item.user_name || `@${item.username}`}
                        </td>
                        <td>
                          <StarRating rating={item.rating} />
                        </td>
                        <td className="admin-feedback-message">
                          {item.comment}
                        </td>
                        <td>{formatDate(item.created_at)}</td>
                        <td>
                          <div className="admin-feedback-toggle-wrap">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={visible}
                              aria-label={`Show ${item.username}'s feedback on landing page`}
                              className={`admin-feedback-toggle ${
                                visible ? "is-on" : ""
                              }`}
                              onClick={() => updateFeedbackVisibility(item)}
                              disabled={Boolean(pendingAction)}
                            >
                              <span />
                            </button>
                            <span
                              className={`admin-toggle-label ${
                                visible ? "is-on" : ""
                              }`}
                            >
                              {pendingAction === actionKey
                                ? "Saving..."
                                : visible
                                  ? "On"
                                  : "Off"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="admin-table-empty" colSpan="5">
                      No feedback has been submitted.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

export default AdminDashboardPage;

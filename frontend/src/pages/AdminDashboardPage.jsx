import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import "../CSS/adminDashboard.css";

const INITIAL_USERS = [
  {
    id: 1,
    name: "Maya Patel",
    username: "mayapatel",
    email: "maya.patel@example.com",
    joined: "Jan 12, 2026",
    status: "Active",
  },
  {
    id: 2,
    name: "Aarav Shah",
    username: "aaravshah",
    email: "aarav.shah@example.com",
    joined: "Jan 10, 2026",
    status: "Active",
  },
  {
    id: 3,
    name: "Isha Rao",
    username: "isharao",
    email: "isha.rao@example.com",
    joined: "Jan 08, 2026",
    status: "Blocked",
  },
  {
    id: 4,
    name: "Neha Joshi",
    username: "nehajoshi",
    email: "neha.joshi@example.com",
    joined: "Jan 05, 2026",
    status: "Active",
  },
];

const INITIAL_FEEDBACK = [
  {
    id: 1,
    user: "Maya Patel",
    rating: 5,
    message: "Querra makes exploring my spreadsheets feel effortless.",
    date: "Jan 14, 2026",
    showOnLanding: true,
  },
  {
    id: 2,
    user: "Aarav Shah",
    rating: 4,
    message: "I can get useful answers without writing SQL by hand.",
    date: "Jan 13, 2026",
    showOnLanding: true,
  },
  {
    id: 3,
    user: "Isha Rao",
    rating: 5,
    message: "The preview makes it easy to trust the results.",
    date: "Jan 11, 2026",
    showOnLanding: false,
  },
  {
    id: 4,
    user: "Neha Joshi",
    rating: 4,
    message: "A simple and friendly way to work with data.",
    date: "Jan 09, 2026",
    showOnLanding: true,
  },
  {
    id: 5,
    user: "Rohan Mehta",
    rating: 5,
    message: "It turns everyday questions into clear spreadsheet insights.",
    date: "Jan 07, 2026",
    showOnLanding: false,
  },
];

function hasAdminSession() {
  try {
    return Boolean(window.localStorage.getItem("querra-admin-token"));
  } catch {
    return false;
  }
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
  const overviewRef = useRef(null);
  const usersRef = useRef(null);
  const feedbackRef = useRef(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [users, setUsers] = useState(INITIAL_USERS);
  const [feedback, setFeedback] = useState(INITIAL_FEEDBACK);
  const [search, setSearch] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const authenticated = hasAdminSession();

  if (!authenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  const filteredUsers = users.filter((user) => {
    const query = search.trim().toLowerCase();
    return (
      !query ||
      user.name.toLowerCase().includes(query) ||
      user.username.toLowerCase().includes(query) ||
      user.email.toLowerCase().includes(query)
    );
  });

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

  function handleLogout() {
    try {
      window.localStorage.removeItem("querra-admin-token");
      navigate("/admin/login", { replace: true });
    } catch {
      setLogoutError("Unable to clear the admin session in this browser.");
    }
  }

  function toggleUserStatus(userId) {
    setUsers((currentUsers) =>
      currentUsers.map((user) =>
        user.id === userId
          ? {
              ...user,
              status: user.status === "Active" ? "Blocked" : "Active",
            }
          : user,
      ),
    );
  }

  function toggleFeedbackVisibility(feedbackId) {
    setFeedback((currentFeedback) =>
      currentFeedback.map((item) =>
        item.id === feedbackId
          ? { ...item, showOnLanding: !item.showOnLanding }
          : item,
      ),
    );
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
            <strong>128</strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Blocked Users</span>
              <span className="admin-stat-icon is-slate">
                <StatIcon name="blocked" />
              </span>
            </div>
            <strong>3</strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Total Queries Executed</span>
              <span className="admin-stat-icon is-green">
                <StatIcon name="queries" />
              </span>
            </div>
            <strong>1,284</strong>
          </article>
          <article className="admin-stat-card">
            <div className="admin-stat-card-top">
              <span>Average Rating</span>
              <span className="admin-stat-icon is-yellow">
                <StatIcon name="star" />
              </span>
            </div>
            <strong>4.7 / 5</strong>
          </article>
        </section>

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
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((user) => (
                    <tr key={user.id}>
                      <td className="admin-user-name">{user.name}</td>
                      <td className="admin-user-username">
                        @{user.username}
                      </td>
                      <td>{user.email}</td>
                      <td>{user.joined}</td>
                      <td>
                        <span
                          className={`admin-status-pill ${
                            user.status === "Active"
                              ? "is-active"
                              : "is-blocked"
                          }`}
                        >
                          {user.status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`admin-user-action ${
                            user.status === "Active"
                              ? "is-block"
                              : "is-unblock"
                          }`}
                          onClick={() => toggleUserStatus(user.id)}
                        >
                          {user.status === "Active" ? "Block" : "Unblock"}
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="admin-table-empty" colSpan="6">
                      No users match your search.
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
                {feedback.map((item) => (
                  <tr key={item.id}>
                    <td className="admin-user-name">{item.user}</td>
                    <td>
                      <StarRating rating={item.rating} />
                    </td>
                    <td className="admin-feedback-message">{item.message}</td>
                    <td>{item.date}</td>
                    <td>
                      <div className="admin-feedback-toggle-wrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.showOnLanding}
                          aria-label={`Show ${item.user}'s feedback on landing page`}
                          className={`admin-feedback-toggle ${
                            item.showOnLanding ? "is-on" : ""
                          }`}
                          onClick={() => toggleFeedbackVisibility(item.id)}
                        >
                          <span />
                        </button>
                        <span
                          className={`admin-toggle-label ${
                            item.showOnLanding ? "is-on" : ""
                          }`}
                        >
                          {item.showOnLanding ? "On" : "Off"}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

export default AdminDashboardPage;

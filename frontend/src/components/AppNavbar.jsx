import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import { useAuth } from "../context/AuthContext";

function getInitials(fullName) {
  if (!fullName) {
    return "U";
  }
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function AppNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const initials = getInitials(user?.full_name);

  function handleLogout() {
    setMenuOpen(false);
    logout();
    navigate("/", { replace: true });
  }

  return (
    <header className="app-header">
      <div className="app-navbar-inner">
        <Link to="/dashboard" onClick={() => setMenuOpen(false)}>
          <Logo />
        </Link>

        <nav className="app-nav-links">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              isActive ? "app-nav-link active" : "app-nav-link"
            }
          >
            User Dashboard
          </NavLink>
          <NavLink
            to="/workspace"
            className={({ isActive }) =>
              isActive ? "app-nav-link active" : "app-nav-link"
            }
          >
            Workspace
          </NavLink>
          <NavLink
            to="/feedback"
            className={({ isActive }) =>
              isActive ? "app-nav-link active" : "app-nav-link"
            }
          >
            Feedback
          </NavLink>
          <NavLink
            to="/profile"
            className={({ isActive }) =>
              isActive ? "app-nav-link active" : "app-nav-link"
            }
          >
            Profile
          </NavLink>
        </nav>

        <div className="app-nav-actions">
          <ThemeToggle />
          <Link
            to="/profile"
            className="app-avatar-badge"
            title={user?.full_name || "Profile"}
          >
            {initials}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="app-logout-btn"
          >
            Log Out
          </button>
        </div>

        <div className="app-mobile-controls">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            className="app-mobile-btn"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {menuOpen ? (
                <path d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="app-mobile-drawer">
          <NavLink
            to="/dashboard"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              isActive ? "app-drawer-link active" : "app-drawer-link"
            }
          >
            User Dashboard
          </NavLink>
          <NavLink
            to="/workspace"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              isActive ? "app-drawer-link active" : "app-drawer-link"
            }
          >
            Workspace
          </NavLink>
          <NavLink
            to="/feedback"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              isActive ? "app-drawer-link active" : "app-drawer-link"
            }
          >
            Feedback
          </NavLink>
          <NavLink
            to="/profile"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              isActive ? "app-drawer-link active" : "app-drawer-link"
            }
          >
            Profile
          </NavLink>

          <div className="app-mobile-drawer-actions">
            <span className="app-drawer-user">
              {user?.full_name} (@{user?.username})
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="app-logout-btn"
            >
              Log Out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

export default AppNavbar;
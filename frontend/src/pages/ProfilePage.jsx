import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppNavbar from "../components/AppNavbar";
import { useAuth } from "../context/AuthContext";

function getInitials(fullName) {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "MP";
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function ProfilePage() {
  const [fullName, setFullName] = useState("Maya Patel");
  const [email, setEmail] = useState("maya@example.com");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const username = "mayapatel";
  const { logout } = useAuth();
  const navigate = useNavigate();

  function handleSubmit(event) {
    event.preventDefault();
  }

  function handlePasswordSubmit(event) {
    event.preventDefault();
  }

  function handleLogout() {
    logout();
    navigate("/", { replace: true });
  }

  return (
    <div className="app-page">
      <AppNavbar />

      <main className="app-container">
        <p className="app-eyebrow">PERSONAL SETTINGS</p>
        <h1 className="app-title">Profile &amp; Theme Preferences</h1>
        <p className="app-subtitle">
          Manage your account and make Querra feel like your workspace.
        </p>

        <section className="dash-panel mt-6">
          <div className="dash-panel-header">
            <div>
              <h2 className="dash-panel-title">Account Details</h2>
              <p className="dash-panel-sub">
                Update your personal information and security settings.
              </p>
            </div>
          </div>

          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-sm font-bold text-blue-600">
              {getInitials(fullName)}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">{fullName}</p>
              <p className="mt-0.5 text-xs text-slate-500">@{username}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-full-name" className="auth-label block">
                  Full Name
                </label>
                <input
                  id="profile-full-name"
                  className="auth-input mt-1.5"
                  type="text"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </div>

              <div>
                <label htmlFor="profile-username" className="auth-label block">
                  Username
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="profile-username"
                    className="auth-input pr-10"
                    type="text"
                    value={username}
                    disabled
                  />
                  <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                  </svg>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Fixed after registration
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="profile-email" className="auth-label block">
                Email Address
              </label>
              <input
                id="profile-email"
                className="auth-input mt-1.5"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 px-3 py-2.5 sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-500">Joined</p>
                <p className="text-xs font-semibold text-slate-800">
                  Nov 03, 2026
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Last Login</p>
                <p className="text-xs font-semibold text-slate-800">
                  Dec 16, 2026
                </p>
              </div>
            </div>

            <button
              type="submit"
              className="dash-primary-btn mt-3 cursor-pointer border-0"
            >
              Save Changes
            </button>
          </form>

          <section className="mt-5 border-t border-slate-200 pt-4">
            <h2 className="text-sm font-bold text-slate-900">
              Change Password
            </h2>

            <form onSubmit={handlePasswordSubmit}>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="current-password"
                    className="auth-label block"
                  >
                    Current Password
                  </label>
                  <input
                    id="current-password"
                    className="auth-input mt-1.5"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={(event) =>
                      setCurrentPassword(event.target.value)
                    }
                  />
                </div>

                <div>
                  <label htmlFor="new-password" className="auth-label block">
                    New Password
                  </label>
                  <input
                    id="new-password"
                    className="auth-input mt-1.5"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  className="dash-secondary-btn cursor-pointer"
                >
                  Update Password
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="app-logout-btn"
                >
                  Log Out
                </button>
              </div>
            </form>
          </section>
        </section>
      </main>
    </div>
  );
}

export default ProfilePage;

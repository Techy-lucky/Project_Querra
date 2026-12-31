import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppNavbar from "../components/AppNavbar";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/apiClient";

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

function formatDate(value) {
  if (!value) {
    return "—";
  }

  const normalizedValue =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00`
      : value;
  const date = new Date(normalizedValue);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(date);
}

function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const { logout, token } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let isCancelled = false;

    async function loadProfile() {
      try {
        const data = await apiRequest("/api/profile", { token });
        if (!isCancelled) {
          if (!data?.user) {
            throw new Error("Profile details were not returned by the server.");
          }
          setProfile(data.user);
          setFullName(data.user.full_name);
          setEmail(data.user.email);
          setError("");
        }
      } catch (requestError) {
        if (!isCancelled) {
          setError(requestError.message);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      isCancelled = true;
    };
  }, [token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaveError("");
    setSaveSuccess("");

    const updatedFullName = fullName.trim();
    const updatedEmail = email.trim();
    if (!updatedFullName || !updatedEmail) {
      setSaveError("Please enter both your full name and email address.");
      return;
    }

    setSaving(true);
    try {
      const data = await apiRequest("/api/profile", {
        method: "PUT",
        body: {
          full_name: updatedFullName,
          email: updatedEmail,
        },
        token,
      });
      if (!data?.user) {
        throw new Error("Updated profile details were not returned by the server.");
      }

      setProfile(data.user);
      setFullName(data.user.full_name);
      setEmail(data.user.email);
      setSaveSuccess("Your profile has been updated.");
    } catch (requestError) {
      setSaveError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword || !newPassword) {
      setPasswordError("Please enter both your current and new password.");
      return;
    }

    setPasswordSaving(true);
    try {
      await apiRequest("/api/profile/password", {
        method: "PUT",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
        token,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordSuccess("Your password has been updated.");
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setPasswordSaving(false);
    }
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

          {loading ? (
            <p className="text-sm text-slate-500" role="status">
              Loading profile...
            </p>
          ) : error ? (
            <div className="auth-error-box" role="alert">
              {error}
            </div>
          ) : (
            <>
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-sm font-bold text-blue-600">
                  {getInitials(fullName)}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {fullName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    @{profile.username}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-full-name"
                      className="auth-label block"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-full-name"
                      className="auth-input mt-1.5"
                      type="text"
                      value={fullName}
                      onChange={(event) => {
                        setFullName(event.target.value);
                        setSaveError("");
                        setSaveSuccess("");
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-username"
                      className="auth-label block"
                    >
                      Username
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="profile-username"
                        className="auth-input pr-10 disabled:opacity-100"
                        type="text"
                        value={profile.username}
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
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setSaveError("");
                      setSaveSuccess("");
                    }}
                  />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 px-3 py-2.5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-slate-500">Joined</p>
                    <p className="text-xs font-semibold text-slate-800">
                      {formatDate(profile.created_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Last Login</p>
                    <p className="text-xs font-semibold text-slate-800">
                      {profile.last_login
                        ? formatDate(profile.last_login)
                        : "Not recorded yet"}
                    </p>
                  </div>
                </div>

                {saveError && (
                  <div className="auth-error-box mt-3" role="alert">
                    {saveError}
                  </div>
                )}
                {saveSuccess && (
                  <p
                    className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                    role="status"
                  >
                    {saveSuccess}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="dash-primary-btn mt-3 cursor-pointer border-0 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </form>
            </>
          )}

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
                  <div className="auth-password-wrap mt-1.5">
                    <input
                      id="current-password"
                      className="auth-input"
                      type={showCurrentPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter current password"
                      value={currentPassword}
                      onChange={(event) => {
                        setCurrentPassword(event.target.value);
                        setPasswordError("");
                        setPasswordSuccess("");
                      }}
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() =>
                        setShowCurrentPassword(!showCurrentPassword)
                      }
                      aria-label={
                        showCurrentPassword
                          ? "Hide current password"
                          : "Show current password"
                      }
                      aria-pressed={showCurrentPassword}
                      title={
                        showCurrentPassword
                          ? "Hide current password"
                          : "Show current password"
                      }
                    >
                      {showCurrentPassword ? (
                        <svg
                          aria-hidden="true"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg
                          aria-hidden="true"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="new-password" className="auth-label block">
                    New Password
                  </label>
                  <div className="auth-password-wrap mt-1.5">
                    <input
                      id="new-password"
                      className="auth-input"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(event) => {
                        setNewPassword(event.target.value);
                        setPasswordError("");
                        setPasswordSuccess("");
                      }}
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={
                        showNewPassword
                          ? "Hide new password"
                          : "Show new password"
                      }
                      aria-pressed={showNewPassword}
                      title={
                        showNewPassword
                          ? "Hide new password"
                          : "Show new password"
                      }
                    >
                      {showNewPassword ? (
                        <svg
                          aria-hidden="true"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg
                          aria-hidden="true"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {passwordError && (
                <div className="auth-error-box mt-3" role="alert">
                  {passwordError}
                </div>
              )}
              {passwordSuccess && (
                <p
                  className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                  role="status"
                >
                  {passwordSuccess}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="dash-secondary-btn cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {passwordSaving ? "Updating..." : "Update Password"}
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

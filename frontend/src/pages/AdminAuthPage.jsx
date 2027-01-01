import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../utils/apiClient";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { useAdminKey } from "../context/AdminKeyContext";

function PasswordIcon({ visible }) {
  return visible ? (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AdminAuthPage({ mode }) {
  const isSignup = mode === "signup";
  const navigate = useNavigate();
  const location = useLocation();
  const {
    secretKey: adminSecretKey,
    setSecretKey: setAdminSecretKey,
    verified: keyVerified,
    setVerified: setKeyVerified,
    clearAdminKey,
  } = useAdminKey();
  const [fullName, setFullName] = useState("");
  const [usernameOrEmail, setUsernameOrEmail] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showAdminSecretKey, setShowAdminSecretKey] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [checkingSavedKey, setCheckingSavedKey] = useState(
    !isSignup &&
      location.state?.verifySavedKey === true &&
      Boolean(adminSecretKey) &&
      !keyVerified,
  );
  const autoVerifyAttempted = useRef(false);

  useEffect(() => {
    if (
      isSignup ||
      location.state?.verifySavedKey !== true ||
      !adminSecretKey ||
      keyVerified ||
      autoVerifyAttempted.current
    ) {
      setCheckingSavedKey(false);
      return;
    }

    autoVerifyAttempted.current = true;
    let cancelled = false;
    setCheckingSavedKey(true);
    apiRequest("/api/admin/verify-key", {
      method: "POST",
      body: { secret_key: adminSecretKey },
    })
      .then((result) => {
        if (!cancelled) {
          if (result.valid === true) {
            setError("");
            setKeyVerified(true);
          } else {
            setError("Invalid admin secret key.");
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCheckingSavedKey(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    adminSecretKey,
    isSignup,
    keyVerified,
    location.state,
    setKeyVerified,
  ]);

  async function handleVerifyKey(event) {
    event.preventDefault();
    setError("");

    if (!adminSecretKey.trim()) {
      setError("Please enter the admin secret key.");
      return;
    }

    setVerifyingKey(true);
    try {
      const result = await apiRequest("/api/admin/verify-key", {
        method: "POST",
        body: { secret_key: adminSecretKey },
      });
      if (result.valid !== true) {
        setError("Invalid admin secret key.");
        return;
      }
      setError("");
      setKeyVerified(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifyingKey(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!isSignup && !keyVerified) {
      setError("Verify the admin secret key before continuing.");
      return;
    }
    if (isSignup && !adminSecretKey.trim()) {
      setError("Please enter the Admin Secret Key.");
      return;
    }

    const cleanName = fullName.trim();
    const cleanUsernameOrEmail = usernameOrEmail.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = usernameOrEmail.trim().toLowerCase();

    if (isSignup && (cleanName.length < 2 || cleanName.length > 100)) {
      setError("Full name must be between 2 and 100 characters.");
      return;
    }
    if (isSignup && !/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setError(
        "Username must be 3 to 30 characters using only letters, numbers, and underscores.",
      );
      return;
    }
    if (
      isSignup &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!isSignup && !cleanUsernameOrEmail) {
      setError("Please enter your admin username or email.");
      return;
    }
    if (!password.trim()) {
      setError("Please enter a password.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError("Password must not exceed 72 bytes.");
      return;
    }

    const endpoint = isSignup ? "/api/admin/signup" : "/api/admin/login";
    const body = isSignup
      ? {
          full_name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          password,
          secret_key: adminSecretKey.trim(),
        }
      : {
          username_or_email: cleanUsernameOrEmail,
          password,
          admin_secret_key: adminSecretKey,
        };

    setSubmitting(true);
    try {
      const data = await apiRequest(endpoint, { method: "POST", body });
      try {
        window.localStorage.setItem("querra-admin-token", data.token);
      } catch {
        throw new Error(
          "Admin authentication succeeded, but this browser could not save the admin session.",
        );
      }
      setPassword("");
      clearAdminKey();
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          <Link
            to="/"
            onClick={clearAdminKey}
            className="admin-auth-brand"
            aria-label="Querra Admin home"
          >
            <Logo />
            <span className="admin-auth-brand-label">Admin</span>
          </Link>
          <div className="auth-topbar-right">
            <ThemeToggle />
            <Link to="/" onClick={clearAdminKey} className="auth-back-link">
              ← Back to Querra
            </Link>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-card-single admin-auth-card">
          <span className="admin-portal-badge">ADMIN PORTAL</span>
          <h1 className="auth-heading">
            {isSignup
              ? "Admin Sign Up"
              : keyVerified
                ? "Admin Log In"
                : "Admin Portal Access"}
          </h1>
          {(isSignup || keyVerified) && (
            <p className="auth-subheading">
              {isSignup
                ? "Create an admin account to manage Querra."
                : "Sign in to manage users and feedback."}
            </p>
          )}

          {error && (
            <div className="auth-error-box" role="alert">
              {error}
            </div>
          )}
          {!isSignup && !keyVerified && !checkingSavedKey ? (
            <form onSubmit={handleVerifyKey} className="auth-form">
              <div className="auth-field admin-secret-key-field">
                <label htmlFor="admin-secret-key" className="auth-label">
                  <span>Enter secret key to access admin panel</span>
                  <span className="admin-required-pill">Required</span>
                </label>
                <div className="auth-password-wrap">
                  <input
                    id="admin-secret-key"
                    type={showAdminSecretKey ? "text" : "password"}
                    value={adminSecretKey}
                    onChange={(event) => {
                      setAdminSecretKey(event.target.value);
                      setError("");
                    }}
                    className="auth-input"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() =>
                      setShowAdminSecretKey((visible) => !visible)
                    }
                    aria-label={
                      showAdminSecretKey
                        ? "Hide admin secret key"
                        : "Show admin secret key"
                    }
                    title={
                      showAdminSecretKey
                        ? "Hide admin secret key"
                        : "Show admin secret key"
                    }
                  >
                    <PasswordIcon visible={showAdminSecretKey} />
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={verifyingKey}
                className="auth-submit-btn"
              >
                {verifyingKey ? "Verifying..." : "Verify Key"}
              </button>
            </form>
          ) : checkingSavedKey ? (
            <p className="auth-subheading" role="status">
              Checking saved admin access...
            </p>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="auth-form">
                {isSignup && (
                  <>
                    <div className="auth-field">
                      <label htmlFor="admin-full-name" className="auth-label">
                        Full Name
                      </label>
                      <input
                        id="admin-full-name"
                        type="text"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        className="auth-input"
                        autoComplete="name"
                        required
                      />
                    </div>
                    <div className="auth-field">
                      <label htmlFor="admin-username" className="auth-label">
                        Username
                      </label>
                      <input
                        id="admin-username"
                        type="text"
                        value={usernameOrEmail}
                        onChange={(event) =>
                          setUsernameOrEmail(event.target.value)
                        }
                        className="auth-input"
                        autoComplete="username"
                        required
                      />
                    </div>
                    <div className="auth-field">
                      <label htmlFor="admin-email" className="auth-label">
                        Email
                      </label>
                      <input
                        id="admin-email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        className="auth-input"
                        autoComplete="email"
                        required
                      />
                    </div>
                  </>
                )}

                {!isSignup && (
                  <div className="auth-field">
                    <label htmlFor="admin-identifier" className="auth-label">
                      Admin Username or Email
                    </label>
                    <input
                      id="admin-identifier"
                      type="text"
                      value={usernameOrEmail}
                      onChange={(event) =>
                        setUsernameOrEmail(event.target.value)
                      }
                      className="auth-input"
                      autoComplete="username"
                      required
                    />
                  </div>
                )}

                <div className="auth-field">
                  <label htmlFor="admin-password" className="auth-label">
                    Password
                  </label>
                  <div className="auth-password-wrap">
                    <input
                      id="admin-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="auth-input"
                      autoComplete={
                        isSignup ? "new-password" : "current-password"
                      }
                      required
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      <PasswordIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                {isSignup && !keyVerified && (
                  <div className="auth-field">
                    <label
                      htmlFor="admin-signup-secret-key"
                      className="auth-label"
                    >
                      <span>Admin Secret Key</span>
                      <span className="admin-required-pill">Required</span>
                    </label>
                    <div className="auth-password-wrap">
                      <input
                        id="admin-signup-secret-key"
                        type={showAdminSecretKey ? "text" : "password"}
                        value={adminSecretKey}
                        onChange={(event) => {
                          setAdminSecretKey(event.target.value);
                          setError("");
                        }}
                        className="auth-input"
                        autoComplete="off"
                        aria-required="true"
                      />
                      <button
                        type="button"
                        className="auth-eye-btn"
                        onClick={() =>
                          setShowAdminSecretKey((visible) => !visible)
                        }
                        aria-label={
                          showAdminSecretKey
                            ? "Hide admin secret key"
                            : "Show admin secret key"
                        }
                        title={
                          showAdminSecretKey
                            ? "Hide admin secret key"
                            : "Show admin secret key"
                        }
                      >
                        <PasswordIcon visible={showAdminSecretKey} />
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="auth-submit-btn"
                >
                  {submitting
                    ? isSignup
                      ? "Creating account..."
                      : "Logging in..."
                    : isSignup
                      ? "Sign Up as Admin"
                      : "Log In as Admin"}
                </button>
              </form>

              <p className="auth-switch">
                {isSignup ? (
                  <>
                    Already have an admin account?{" "}
                    <Link
                      to="/admin/login"
                      state={{ verifySavedKey: true }}
                    >
                      Admin Log In
                    </Link>
                  </>
                ) : (
                  <>
                    Need an admin account?{" "}
                    <Link to="/admin/signup">Admin Sign Up</Link>
                  </>
                )}
              </p>
            </>
          )}
        </section>

        <p className="auth-footer-note">© 2026 Querra</p>
      </main>
    </div>
  );
}

export default AdminAuthPage;

import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";

function PasswordEyeIcon({ isVisible }) {
  if (isVisible) {
    return (
      <svg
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
    );
  }

  return (
    <svg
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
  );
}

function SignupPage() {
  const { signup, isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return <div className="auth-loading-screen">Loading your session...</div>;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const cleanName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (cleanName.length > 100) {
      setError("Full name must be 100 characters or fewer.");
      return;
    }

    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setError(
        "Username must be 3 to 30 characters with only letters, numbers, and underscores.",
      );
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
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

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        full_name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        password,
      });
      navigate("/dashboard", { replace: true });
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
          <Link to="/">
            <Logo />
          </Link>
          <div className="auth-topbar-right">
            <ThemeToggle />
            <Link to="/" className="auth-back-link">
              ← Back to overview
            </Link>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-card-split">
          <div className="auth-info-side">
            <div>
              <p className="auth-info-eyebrow">Your data, in plain English</p>
              <h2 className="auth-info-title">
                A workspace for spreadsheet people.
              </h2>
              <p className="auth-info-text">
                Bring your spreadsheets together, edit them in a familiar grid,
                and ask questions in everyday language.
              </p>

              <div className="auth-mode-pills">
                <span className="auth-mode-pill">Excel / CSV</span>
                <span className="auth-mode-pill">Paste Data</span>
                {/* <span className="auth-mode-pill">Manual CRUD</span> */}
              </div>

              <div className="auth-preview-card">
                <p className="auth-preview-label">
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                  </svg>
                  <span>Querra AI</span>
                </p>
                <p className="auth-preview-question">
                  Show students with more than 30 marks
                </p>
                <table className="auth-preview-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Division</th>
                      <th>Marks</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Aarav Shah</td>
                      <td>MCA-A</td>
                      <td className="auth-preview-score">42</td>
                    </tr>
                    <tr>
                      <td>Isha Rao</td>
                      <td>MCA-A</td>
                      <td className="auth-preview-score">37</td>
                    </tr>
                    <tr>
                      <td>Neha Joshi</td>
                      <td>MCA-A</td>
                      <td className="auth-preview-score">34</td>
                    </tr>
                  </tbody>
                </table>

                <div className="auth-preview-sql">
                  <p className="auth-preview-sql-label">Generated SQL</p>
                  <code className="auth-preview-sql-code">
                    {
                      "SELECT Name, Division, Marks FROM mca_marks WHERE Marks > 30;"
                    }
                  </code>
                </div>
              </div>
            </div>

            <div className="auth-info-bottom">
              <ul className="auth-check-list">
                <li>
                  <svg
                    className="auth-check-icon"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  <span>No SQL syntax needed</span>
                </li>
                <li>
                  <svg
                    className="auth-check-icon"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  <span>Review column types & edit rows (CRUD)</span>
                </li>
                <li>
                  <svg
                    className="auth-check-icon"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  <span>Export filtered tables to Excel</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="auth-form-side">
            <h1 className="auth-heading">Create your account</h1>
            <p className="auth-subheading">Set up your Querra workspace.</p>

            {error && <div className="auth-error-box">{error}</div>}

            <form onSubmit={handleSubmit} className="auth-form">
              <div className="auth-field">
                <label htmlFor="signup-fullname" className="auth-label">
                  Full Name
                </label>
                <input
                  id="signup-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Maya Patel"
                  className="auth-input"
                  autoComplete="name"
                />
              </div>

              <div className="auth-field">
                <label htmlFor="signup-username" className="auth-label">
                  Username
                </label>
                <input
                  id="signup-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. mayapatel"
                  className="auth-input"
                  autoComplete="username"
                />
                <p className="auth-hint">
                  Your username is fixed after sign-up.
                </p>
              </div>

              <div className="auth-field">
                <label htmlFor="signup-email" className="auth-label">
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="auth-input"
                  autoComplete="email"
                />
              </div>

              <div className="auth-field">
                <label htmlFor="signup-password" className="auth-label">
                  Password
                </label>
                <div className="auth-password-wrap">
                  <input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
                    className="auth-input"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    <PasswordEyeIcon isVisible={showPassword} />
                  </button>
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="signup-confirm" className="auth-label">
                  Confirm Password
                </label>
                <div className="auth-password-wrap">
                  <input
                    id="signup-confirm"
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="auth-input"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                    title={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                  >
                    <PasswordEyeIcon isVisible={showConfirmPassword} />
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="auth-submit-btn"
              >
                {submitting ? "Creating account..." : "Create Account"}
              </button>
            </form>

            <p className="auth-switch">
              Already have an account? <Link to="/login">Log In</Link>
            </p>
          </div>
        </div>

        <p className="auth-footer-note">© 2026 Querra</p>
      </main>
    </div>
  );
}

export default SignupPage;

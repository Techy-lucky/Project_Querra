import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import FeedbackPage from "./pages/FeedbackPage";
import NotFoundPage from "./pages/NotFoundPage";
import AppNavbar from "./components/AppNavbar";
import ProtectedRoute from "./components/ProtectedRoute";
import ThemeToggle from "./components/ThemeToggle";

function AppPlaceholderPage({ eyebrow, title, description }) {
  return (
    <div className="app-page">
      <AppNavbar />
      <main className="app-container">
        <p className="app-eyebrow">{eyebrow}</p>
        <h1 className="app-title">{title}</h1>
        <p className="app-subtitle">{description}</p>

        <div className="dash-panel" style={{ marginTop: "24px" }}>
          <div className="dash-empty-box">
            <p className="dash-empty-title">Coming up next</p>
            <p className="dash-empty-text">
              This section will be built and connected to MySQL next.
            </p>
            <Link to="/workspace" className="dash-secondary-btn">
              Go to Workspace
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function PublicPlaceholderPage({ title }) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md w-full">
        <div className="flex justify-end mb-4">
          <ThemeToggle />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600 mt-2">
          This page will be built on its own branch next.
        </p>
        <Link
          to="/"
          className="inline-block mt-6 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <AppPlaceholderPage
                eyebrow="Data Overview"
                title="User Dashboard"
                description="Your saved databases, tables, and query overview will appear here."
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workspace"
          element={
            <ProtectedRoute>
              <AppPlaceholderPage
                eyebrow="Data Workspace"
                title="Workspace"
                description="Upload Excel or CSV files, paste cells, edit rows manually, and query your MySQL tables in plain English."
              />
            </ProtectedRoute>
          }
        />
        {/* <Route
          path="/feedback"
          element={
            <ProtectedRoute>
              <AppPlaceholderPage
                eyebrow="Feedback"
                title="Share Your Feedback"
                description="Submit a 1 to 5 star rating and comment for review."
              />
            </ProtectedRoute>
          }
        /> */}
        <Route
          path="/feedback"
          element={
            <ProtectedRoute>
              <FeedbackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <AppPlaceholderPage
                eyebrow="Account"
                title="Profile & Theme Preferences"
                description="Account settings will be expanded next. You can toggle Light and Dark mode anytime from the top navbar."
              />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/login"
          element={<PublicPlaceholderPage title="Admin Log In" />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
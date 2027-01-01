import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import ProfilePage from "./pages/ProfilePage";
import FeedbackPage from "./pages/FeedbackPage";
import AdminLoginPage from "./pages/AdminLoginPage";
import AdminSignupPage from "./pages/AdminSignupPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import NotFoundPage from "./pages/NotFoundPage";
import AppNavbar from "./components/AppNavbar";
import ProtectedRoute from "./components/ProtectedRoute";
import WorkspacePage from "./pages/WorkspacePage";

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
              <>
                <AppNavbar />
                <WorkspacePage />
              </>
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
              <ProfilePage />
            </ProtectedRoute>
          }
        />

        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin/signup" element={<AdminSignupPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

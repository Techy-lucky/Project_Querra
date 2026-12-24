import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import NotFoundPage from "./pages/NotFoundPage";
import ThemeToggle from "./components/ThemeToggle";

function PlaceholderPage({ title }) {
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
        <Route path="/login" element={<PlaceholderPage title="Log In" />} />
        <Route path="/signup" element={<PlaceholderPage title="Sign Up" />} />
        <Route
          path="/dashboard"
          element={<PlaceholderPage title="User Dashboard" />}
        />
        <Route
          path="/workspace"
          element={<PlaceholderPage title="Workspace" />}
        />
        <Route
          path="/feedback"
          element={<PlaceholderPage title="Feedback" />}
        />
        <Route path="/profile" element={<PlaceholderPage title="Profile" />} />
        <Route
          path="/admin/login"
          element={<PlaceholderPage title="Admin Log In" />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
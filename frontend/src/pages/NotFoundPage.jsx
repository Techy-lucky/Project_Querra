import { Link, useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

function NotFoundPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const missingPath = location.pathname;
  const sqlQuery = "SELECT * FROM routes WHERE path = '" + missingPath + "';";

  return (
    <div className="page-wrapper bg-white">
      <Navbar />

      <main className="notfound-main">
        <div className="notfound-card">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold uppercase tracking-wider">
            Route Not Found
          </span>

          <p className="notfound-code mt-4">404</p>

          <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-slate-900">
            We could not find that page.
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
            The link may be outdated or mistyped. Head back to the Querra home
            page and continue from there.
          </p>

          <div className="notfound-sql-box">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Query Check
              </span>
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                0 rows returned
              </span>
            </div>
            <p className="notfound-sql-text">{sqlQuery}</p>
          </div>

          <div className="notfound-actions">
            <Link
              to="/"
              className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Back to Home
            </Link>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Go Back
            </button>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default NotFoundPage;
import { useState } from "react";
import { Link } from "react-router-dom";
import Logo from "./Logo";

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="page-container navbar-inner">
        <Link to="/" onClick={() => setMenuOpen(false)}>
          <Logo />
        </Link>

        <nav className="navbar-links">
          <a
            href="#overview"
            className="text-sm font-semibold text-blue-600 hover:text-blue-700 transition-colors"
          >
            Overview
          </a>
          <a
            href="#features"
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors"
          >
            Features
          </a>
          <a
            href="#feedback"
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors"
          >
            Feedback
          </a>
          <a
            href="#about"
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors"
          >
            About Us
          </a>
        </nav>

        <div className="navbar-actions">
          <Link
            to="/login"
            className="px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Log In
          </Link>
          <Link
            to="/signup"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Sign Up
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          className="mobile-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            {menuOpen ? (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M6 18L18 6M6 6l12 12"
              />
            ) : (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 6h16M4 12h16M4 18h16"
              />
            )}
          </svg>
        </button>
      </div>

      {menuOpen && (
        <div className="mobile-drawer">
          <a
            href="#overview"
            onClick={() => setMenuOpen(false)}
            className="block py-2 text-sm font-semibold text-blue-600"
          >
            Overview
          </a>
          <a
            href="#features"
            onClick={() => setMenuOpen(false)}
            className="block py-2 text-sm font-semibold text-slate-700 hover:text-blue-600"
          >
            Features
          </a>
          <a
            href="#feedback"
            onClick={() => setMenuOpen(false)}
            className="block py-2 text-sm font-semibold text-slate-700 hover:text-blue-600"
          >
            Feedback
          </a>
          <a
            href="#about"
            onClick={() => setMenuOpen(false)}
            className="block py-2 text-sm font-semibold text-slate-700 hover:text-blue-600"
          >
            About Us
          </a>

          <div className="mobile-drawer-actions">
            <Link
              to="/login"
              onClick={() => setMenuOpen(false)}
              className="flex-1 text-center px-4 py-2.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg"
            >
              Log In
            </Link>
            <Link
              to="/signup"
              onClick={() => setMenuOpen(false)}
              className="flex-1 text-center px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg"
            >
              Sign Up
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export default Navbar;
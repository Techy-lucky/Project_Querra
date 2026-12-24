import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";

const NAV_ITEMS = [
  { id: "overview", label: "Overview" },
  { id: "features", label: "Features" },
  { id: "feedback", label: "Feedback" },
  { id: "about", label: "About Us" },
];

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const location = useLocation();

  useEffect(() => {
    if (location.pathname !== "/") {
      setActiveSection("");
      return;
    }

    function handleScroll() {
      const scrollPosition = window.scrollY;
      const pageHeight = document.documentElement.scrollHeight;
      const viewportHeight = window.innerHeight;

      // At the bottom of the page, highlight the final section ("About Us")
      if (
        pageHeight > viewportHeight + 50 &&
        scrollPosition + viewportHeight >= pageHeight - 40
      ) {
        setActiveSection("about");
        return;
      }

      // Check which section has scrolled past 140px from the top (below navbar)
      let current = "overview";
      for (const item of NAV_ITEMS) {
        const section = document.getElementById(item.id);
        if (!section) continue;
        const rect = section.getBoundingClientRect();
        if (rect.top <= 140) {
          current = item.id;
        }
      }

      setActiveSection(current);
    }

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [location.pathname, location.hash]);

  return (
    <header className="site-header">
      <div className="page-container navbar-inner">
        <Link to="/" onClick={() => setMenuOpen(false)}>
          <Logo />
        </Link>

        <nav className="navbar-links">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`/#${item.id}`}
                className={
                  isActive
                    ? "text-sm font-semibold text-blue-600 hover:text-blue-700"
                    : "text-sm font-semibold text-slate-600 hover:text-blue-600"
                }
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="navbar-actions">
          <ThemeToggle />
          <Link
            to="/login"
            className="px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Log In
          </Link>
          <Link
            to="/signup"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            Sign Up
          </Link>
        </div>

        <div className="mobile-controls">
          <ThemeToggle />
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
      </div>

      {menuOpen && (
        <div className="mobile-drawer">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`/#${item.id}`}
                onClick={() => setMenuOpen(false)}
                className={
                  isActive
                    ? "block py-2 text-sm font-semibold text-blue-600"
                    : "block py-2 text-sm font-semibold text-slate-700 hover:text-blue-600"
                }
              >
                {item.label}
              </a>
            );
          })}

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
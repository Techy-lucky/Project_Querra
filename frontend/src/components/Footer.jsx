import Logo from "./Logo";

function Footer() {
  return (
    <footer className="bg-white border-t border-slate-200">
      <div className="page-container footer-layout">
        <div className="footer-brand">
          <Logo />
          <span className="text-xs text-slate-500">© 2026 Querra</span>
        </div>

        <div className="footer-links text-sm text-slate-600">
          <a href="#overview" className="hover:text-blue-600 transition-colors">
            Overview
          </a>
          <a href="#features" className="hover:text-blue-600 transition-colors">
            Features
          </a>
          <a href="#feedback" className="hover:text-blue-600 transition-colors">
            Feedback
          </a>
          <a href="#about" className="hover:text-blue-600 transition-colors">
            About Us
          </a>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
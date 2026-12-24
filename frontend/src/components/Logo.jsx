function Logo() {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
        <svg
          className="w-[18px] h-[18px] text-white"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <line x1="3" y1="10" x2="21" y2="10" />
          <line x1="9" y1="10" x2="9" y2="20" />
        </svg>
      </div>
      <span className="text-xl font-bold tracking-tight text-slate-900">
        Querra
      </span>
    </div>
  );
}

export default Logo;
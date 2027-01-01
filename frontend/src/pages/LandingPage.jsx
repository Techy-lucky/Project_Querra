import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { apiRequest } from "../utils/apiClient";

function getAdminLinkDestination() {
  try {
    return window.localStorage.getItem("querra-admin-token")
      ? "/admin/dashboard"
      : "/admin/login";
  } catch {
    return "/admin/login";
  }
}

function LandingPage() {
  const [feedbackList, setFeedbackList] = useState(null);
  const [feedbackError, setFeedbackError] = useState("");
  const displayedFeedbacks =
    feedbackList?.filter((item) => item.show_on_landing !== false) ?? null;
  const feedbacksToRender =
    displayedFeedbacks && displayedFeedbacks.length > 3
      ? [...displayedFeedbacks, ...displayedFeedbacks]
      : displayedFeedbacks;

  useEffect(() => {
    let isCancelled = false;

    apiRequest("/api/feedback/public")
      .then((data) => {
        if (!isCancelled) {
          setFeedbackList(data.feedback);
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          setFeedbackError(error.message);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    <div className="page-wrapper bg-white">
      <Navbar />

      <main className="main-content">
        {/* HERO SECTION */}
        <section
          id="overview"
          className="hero-section bg-white border-b border-slate-100"
        >
          <div className="page-container">
            <div className="hero-layout">
              {/* Left copy */}
              <div className="hero-copy">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 text-xs font-bold uppercase tracking-wider">
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
                  </svg>
                  <span>AI-Assisted Excel & SQL Workspace</span>
                </div>

                <h1 className="hero-title mt-5 font-bold text-slate-900">
                  Work With Your Spreadsheets in{" "}
                  <span className="hero-highlight text-blue-600">
                    Plain English.
                  </span>
                </h1>

                <p className="hero-subtitle mt-5 text-slate-600">
                  Import Excel or CSV, verify the database schema, and ask
                  questions in plain English. Querra shows the SQL and returns a
                  table you can export.
                </p>

                <div className="hero-actions">
                  <a
                    href="#get-started"
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 text-base font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    <span>Get Started</span>
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 12h14m-6-6l6 6-6 6"
                      />
                    </svg>
                  </a>
                  <a
                    href="#features"
                    className="inline-flex items-center justify-center px-7 py-3.5 text-base font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Explore Features
                  </a>
                </div>

                <div className="mt-6 flex items-center gap-2 text-sm font-medium text-slate-600">
                  <svg
                    className="w-4 h-4 text-emerald-600 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  <span>Works with Excel and CSV</span>
                </div>
              </div>

              {/* Right spreadsheet + SQL preview card */}
              <div className="hero-preview-shell hero-grid-bg">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <rect x="3" y="4" width="18" height="16" rx="2" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                          <line x1="9" y1="10" x2="9" y2="20" />
                        </svg>
                      </div>
                      <span className="text-sm font-bold text-slate-900">
                        college / mca_marks
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                      <span>Excel preview</span>
                    </span>
                  </div>

                  {/* Spreadsheet preview grid */}
                  <div className="preview-table-wrap mt-3">
                    <table className="preview-table">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-2.5 w-9 border-r border-slate-200"></th>
                          <th className="py-2 px-3 font-medium border-r border-slate-200">
                            A
                          </th>
                          <th className="py-2 px-3 font-medium border-r border-slate-200">
                            B
                          </th>
                          <th className="py-2 px-3 font-medium border-r border-slate-200">
                            C
                          </th>
                          <th className="py-2 px-3 font-medium">D</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-slate-700">
                        <tr className="font-semibold text-slate-900">
                          <td className="py-2 px-2.5 bg-slate-50 text-slate-500 border-r border-slate-200">
                            01
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Roll No.
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Name
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Dept
                          </td>
                          <td className="py-2 px-3">Marks</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-2.5 bg-slate-50 text-slate-500 border-r border-slate-200">
                            02
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            101
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Aarav Shah
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            MCA
                          </td>
                          <td className="py-2 px-3 font-semibold text-blue-600 bg-blue-50 ring-2 ring-inset ring-blue-500">
                            42
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 px-2.5 bg-slate-50 text-slate-500 border-r border-slate-200">
                            03
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            102
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Maya Patel
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            MCA
                          </td>
                          <td className="py-2 px-3">28</td>
                        </tr>
                        <tr>
                          <td className="py-2 px-2.5 bg-slate-50 text-slate-500 border-r border-slate-200">
                            04
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            103
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            Isha Rao
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200">
                            MCA
                          </td>
                          <td className="py-2 px-3">37</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Prompt input bar */}
                  <div className="preview-prompt-bar">
                    <div className="preview-prompt-text">
                      <svg
                        className="w-4 h-4 text-emerald-600 shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
                      </svg>
                      <span className="text-sm font-semibold text-slate-800">
                        Show students with more than 30 marks
                      </span>
                    </div>
                    <span className="preview-ask-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap shrink-0">
                      <span>Ask AI</span>
                      <svg
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 12h14m-6-6l6 6-6 6"
                        />
                      </svg>
                    </span>
                  </div>

                  {/* Dark SQL preview */}
                  <div className="preview-sql-box">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Generated SQL
                    </p>
                    <p className="sql-code-text mt-1">
                      {"SELECT * FROM mca_marks WHERE Marks > 30;"}
                    </p>
                  </div>

                  {/* Result status strip */}
                  <div className="mt-3 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                      <svg
                        className="w-3.5 h-3.5 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      <span>2 students matched in this preview</span>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                      Result
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 01 / HOW IT WORKS */}
        <section id="how-it-works" className="section-block bg-white">
          <div className="page-container">
            <p className="text-xs font-bold text-blue-600 uppercase tracking-wider">
              01 / How It Works
            </p>
            <h2 className="section-heading mt-2 font-bold text-slate-900">
              From spreadsheet to answer.
            </h2>
            <p className="mt-2.5 text-base text-slate-600">
              A simple workflow, from the file you already have to the table you
              need.
            </p>

            <div className="steps-grid">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center justify-between gap-2 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                      />
                    </svg>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Step 01
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Upload or Paste Excel
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Bring in an Excel or CSV file, or paste a range straight from
                  your clipboard.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center justify-between gap-2 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <svg
                      className="w-5 h-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                      <line x1="9" y1="10" x2="9" y2="20" />
                    </svg>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Step 02
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Verify & save the schema
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Check column names and detected SQL types before saving your
                  table safely to MySQL.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center justify-between gap-2 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <svg
                      className="w-5 h-5"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
                    </svg>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Step 03
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Query with AI & export
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Ask a question in plain English, review the generated SQL, and
                  export the result to Excel.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 02 / FEATURES */}
        {/* 02 / FEATURES */}
        <section
          id="features"
          className="section-block features-pattern border-y border-slate-200"
        >
          <div className="page-container">
            <p className="text-xs font-bold text-blue-600 uppercase tracking-wider">
              02 / Features
            </p>
            <h2 className="section-heading mt-2 font-bold text-slate-900">
              Everything you need to work with data.
            </h2>
            <p className="mt-2.5 text-base text-slate-600">
              Edit, organise, query, and export without leaving your workspace.
            </p>

            <div className="features-grid">
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <svg
                      className="w-5 h-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                      <line x1="9" y1="10" x2="9" y2="20" />
                    </svg>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600">
                    A1 / Editable
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Live Editable Grid & CRUD
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Add, edit, or delete rows and columns directly in a familiar
                  spreadsheet grid.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <svg
                      className="w-5 h-5"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
                    </svg>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-100 text-xs font-semibold text-emerald-700">
                    <svg
                      className="w-3 h-3"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z" />
                    </svg>
                    <span>Ask in plain English</span>
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Plain-English Queries & SQL
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Ask in plain English, inspect the generated SQL, and get a
                  structured result with a short summary.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <ellipse cx="12" cy="5" rx="8" ry="3" />
                      <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                      <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
                    </svg>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600">
                    college / mca_marks
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Multi-Database & Sheet Support
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Organise multiple databases and uploaded sheets cleanly inside
                  one workspace with per-user table isolation.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <div className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <svg
                        key={index}
                        className="w-3 h-3 text-slate-600"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.967a1 1 0 00.95.69h4.171c.969 0 1.371 1.24.588 1.81l-3.375 2.452a1 1 0 00-.364 1.118l1.287 3.966c.3.922-.755 1.688-1.54 1.118l-3.375-2.452a1 1 0 00-1.175 0l-3.375 2.452c-.784.57-1.838-.196-1.539-1.118l1.287-3.966a1 1 0 00-.364-1.118L2.044 9.394c-.783-.57-.38-1.81.588-1.81h4.17a1 1 0 00.951-.69l1.296-3.967z" />
                      </svg>
                    ))}
                  </div>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Query History & Feedback
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Revisit past prompts and rate each response with 1–5 star
                  feedback.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 03 / USER FEEDBACK */}
        <section id="feedback" className="section-block bg-white">
          <div className="page-container">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                  03 / User Feedback
                </p>
                <h2 className="section-heading mt-2 font-bold text-slate-900">
                  What people say about Querra.
                </h2>
                <p className="mt-2.5 text-base text-slate-600">
                  Feedback shared by the Querra community.
                </p>
              </div>

              <Link
                to="/feedback"
                className="px-4 py-2 text-sm font-semibold text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                Share Feedback
              </Link>
            </div>

            {feedbackError ? (
              <p className="mt-6 text-sm text-red-600">{feedbackError}</p>
            ) : feedbackList === null ? (
              <p className="mt-6 text-sm text-slate-500">
                Loading feedback...
              </p>
            ) : displayedFeedbacks.length === 0 ? (
              <div className="feedback-empty-card">
                <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 10h8M8 14h5m-9 6l2.5-3.5A2 2 0 018.1 16H19a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 001 1.73V20z"
                    />
                  </svg>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  No feedback yet
                </h3>
                <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
                  We have not published any reviews yet. Try Querra and be the
                  first to share your experience.
                </p>
                <Link
                  to="/feedback"
                  className="inline-block mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  Write the First Review
                </Link>
              </div>
            ) : (
              <div className="feedback-marquee">
                <div
                  className={`feedback-grid ${
                    displayedFeedbacks.length > 3
                      ? "feedback-track--animated"
                      : ""
                  }`}
                >
                  {feedbacksToRender.map((review, index) => (
                    <div
                      key={`${review.feedback_id}-${index}`}
                      className="bg-slate-50 border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-0.5 mb-4">
                          {Array.from({ length: 5 }).map((_, starIndex) => (
                            <svg
                              key={starIndex}
                              className={`w-4 h-4 ${
                                starIndex < review.rating
                                  ? "text-amber-500"
                                  : "text-slate-300"
                              }`}
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.967a1 1 0 00.95.69h4.171c.969 0 1.371 1.24.588 1.81l-3.375 2.452a1 1 0 00-.364 1.118l1.287 3.966c.3.922-.755 1.688-1.54 1.118l-3.375-2.452a1 1 0 00-1.175 0l-3.375 2.452c-.784.57-1.838-.196-1.539-1.118l1.287-3.966a1 1 0 00-.364-1.118L2.044 9.394c-.783-.57-.38-1.81.588-1.81h4.17a1 1 0 00.951-.69l1.296-3.967z" />
                            </svg>
                          ))}
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed">
                          “{review.comment}”
                        </p>
                      </div>

                      <div className="mt-6 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-blue-600">
                          {review.user_name}
                        </span>
                        <span className="text-slate-500">
                          {new Date(review.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 04 / ABOUT US + SIGN UP / LOG IN CTA */}
        <section
          id="about"
          className="section-block bg-slate-50 border-t border-slate-100"
        >
          <div className="page-container">
            <div className="about-card">
              <div className="about-layout">
                <div>
                  <p className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                    04 / About Us
                  </p>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                    Simple database power without writing complex setup code
                  </h2>
                  <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
                    Querra is designed for students, small teams, and everyday
                    spreadsheet users who want reliable SQL querying without
                    memorising commands or worrying about AI token limits. Store
                    your data once, edit it anytime, and verify every query that
                    runs.
                  </p>
                </div>

                <div className="team-grid">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 text-sm font-bold flex items-center justify-center mb-3">
                      LV
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Lakshit Varma
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      UI/UX, Workspace & AI Query Flow
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
                    <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 text-sm font-bold flex items-center justify-center mb-3">
                      MT
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Mayureshwar Tawde
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Dashboards, Feedback &{" "}
                      <Link
                        to={getAdminLinkDestination()}
                        className="hero-hidden-admin-link"
                      >
                        Admin
                      </Link>{" "}
                      Panel
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Sign Up / Log In Section (scroll target for Get Started) */}
            <div id="get-started" className="cta-banner">
              <p className="text-xs font-bold text-blue-400 uppercase tracking-wider">
                Get Started With Querra
              </p>
              <h2 className="cta-heading mt-3 font-bold text-white max-w-2xl mx-auto">
                Ready to launch your Querra workspace?
              </h2>

              <div className="cta-actions">
                <Link
                  to="/signup"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 text-base font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500"
                >
                  <span>Sign Up</span>
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 12h14m-6-6l6 6-6 6"
                    />
                  </svg>
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center px-7 py-3.5 text-base font-semibold text-white bg-slate-800 border border-slate-600 rounded-lg hover:bg-slate-700"
                >
                  Log In
                </Link>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-1.5">
                  <svg
                    className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  <span>No SQL syntax needed</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <svg
                    className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  <span>Export filtered tables to Excel</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

export default LandingPage;

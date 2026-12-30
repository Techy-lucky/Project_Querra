import { useState } from "react";
import AppNavbar from "../components/AppNavbar";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/apiClient";

const MAX_CHARS = 500;

function FeedbackPage() {
  const { token } = useAuth();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function handleMessageChange(event) {
    const value = event.target.value;
    if (value.length <= MAX_CHARS) {
      setMessage(value);
      setSubmitted(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (rating === 0) {
      setError("Please select a star rating from 1 to 5.");
      return;
    }

    if (message.trim() === "") {
      setError("Please write a short feedback message.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      await apiRequest("/api/feedback/", {
        method: "POST",
        body: { rating, comment: message.trim() },
        token,
      });
      setSubmitted(true);
      setRating(0);
      setMessage("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppNavbar />

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-9">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Share Your Feedback
          </h1>
          <p className="text-sm text-slate-500 mt-1.5 mb-6">
            Approved feedback may be displayed on the Querra Landing Page.
          </p>

          <form onSubmit={handleSubmit}>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              Your rating
            </label>
            <div className="flex items-center flex-wrap gap-2 mb-5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    setRating(star);
                    setError("");
                    setSubmitted(false);
                  }}
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center cursor-pointer ${
                    star <= rating
                      ? "border-amber-500 bg-amber-50 text-amber-500"
                      : "border-slate-200 bg-slate-50 text-slate-500 hover:border-blue-300 hover:bg-blue-50"
                  }`}
                  aria-label={`Rate ${star} out of 5 stars`}
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill={star <= rating ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </button>
              ))}
              <span className="text-xs text-slate-500 ml-1">
                {rating === 0 ? "Select 1–5 stars" : `${rating} / 5 selected`}
              </span>
            </div>

            <label
              htmlFor="feedback-message"
              className="block text-sm font-semibold text-slate-900 mb-2"
            >
              Feedback Message
            </label>
            <div className="relative mb-4">
              <textarea
                id="feedback-message"
                className="w-full min-h-28 px-3.5 py-3 pb-7 border border-slate-300 rounded-xl text-sm text-slate-900 resize-y focus:outline-none focus:border-blue-600"
                placeholder="What worked well? What could be better?"
                value={message}
                onChange={handleMessageChange}
              />
              <span className="absolute right-3 bottom-2.5 text-xs text-slate-500 pointer-events-none">
                {message.length} / {MAX_CHARS}
              </span>
            </div>

            {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
            {submitted && (
              <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 mb-4">
                Thanks! Your feedback has been recorded.
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Submitting..." : "Submit Feedback"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

export default FeedbackPage;
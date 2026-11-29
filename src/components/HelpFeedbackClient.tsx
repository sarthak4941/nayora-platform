"use client";

import React, { useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, Send } from "lucide-react";

const FAQS = [
  {
    q: "How does NAYORA decide if I am Eligible, Needs More Info, or Not Eligible?",
    a: "Eligibility is evaluated by explicit deterministic rules in backend TypeScript code against your Student Profile fields (education level, GPA normalized across 4.0/10.0/100%, Indian state domicile, age, and optional annual income). AI Copilot never guesses or overrides eligibility.",
  },
  {
    q: "What is the difference between 'Apply inside NAYORA' and 'Guided + External Portal'?",
    a: "Programs marked 'Apply inside NAYORA' let you complete Student Details, Opportunity Questions, Document Upload, Review, and Final Submission directly on NAYORA and receive a Reference ID (e.g., NYR-2026-XXXXXX). External portal programs prepare your answers and documents honestly first, then hand off to the portal link without falsely marking an external click as submitted.",
  },
  {
    q: "Why does NAYORA show 'DEMO DATA' badges on catalog opportunities?",
    a: "To maintain complete honesty for judges and students, this repository uses curated illustrative demonstration opportunities with .example URLs instead of fabricated live government deadlines or fake official endorsements.",
  },
  {
    q: "Is Aadhaar or sensitive personal information mandatory?",
    a: "No. NAYORA does not ask for Aadhaar by default. Annual family income is strictly optional and only needed when you wish to verify income-capped schemes. Uploaded documents require your explicit consent checkbox and are stored privately per user account.",
  },
  {
    q: "Why does AI Copilot say 'Simulated Fallback Mode' right now?",
    a: "When GEMINI_API_KEY (or GOOGLE_API_KEY) or OPENAI_API_KEY is not set in server environment variables (.env.local), NAYORA safely runs deterministic structured fallback guidance so Copilot stays helpful without fake claims. Adding a server key activates live streaming AI automatically.",
  },
];

export function HelpFeedbackClient() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [category, setCategory] = useState("feature_request");
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");
  const [error, setError] = useState("");

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setDoneMsg("");
    if (message.trim().length < 5) {
      setError("Please write at least 5 characters so we can act on your feedback.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "feedback",
          feedbackCategory: category,
          rating,
          message,
          pagePath: "/help",
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || "Unable to submit feedback right now.");
        return;
      }
      setDoneMsg("Thank you! Your feedback has been saved in NAYORA.");
      setMessage("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-12">
      {/* Left: Accordion FAQ */}
      <div className="lg:col-span-7 space-y-3">
        <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
          Frequently Asked Questions
        </h2>
        {FAQS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={item.q} className="nayora-panel rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="flex w-full items-center justify-between gap-4 p-5 text-left"
                aria-expanded={isOpen}
              >
                <span className="font-display text-sm font-semibold text-[var(--ny-text)]">
                  {item.q}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--ny-accent-text)] transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {isOpen && (
                <div className="border-t border-[var(--ny-border)] px-5 pb-5 pt-3 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Right: Live Feedback Form */}
      <div className="lg:col-span-5">
        <form
          onSubmit={handleFeedback}
          className="nayora-panel rounded-2xl p-6 space-y-4"
        >
          <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
            Send Feedback or Report a Gap
          </h2>
          <p className="text-xs text-[var(--ny-text-muted)]">
            Spot a confusing term, missing Indian state criterion, or UX friction?
            Submit feedback directly to the local NAYORA database.
          </p>

          <div>
            <label
              htmlFor="fb-category"
              className="block text-xs font-medium text-[var(--ny-text-secondary)]"
            >
              Feedback Topic
            </label>
            <select
              id="fb-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="feature_request">Feature Suggestion</option>
              <option value="bug_report">Bug / Broken Flow</option>
              <option value="eligibility_rule">Eligibility Rule Clarity</option>
              <option value="accessibility">Accessibility / Mobile UX</option>
              <option value="general">General Feedback</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="fb-rating"
              className="block text-xs font-medium text-[var(--ny-text-secondary)]"
            >
              Experience Rating (1–5)
            </label>
            <div className="mt-1.5 flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-all ${
                    rating === n
                      ? "border-[var(--ny-accent)] bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                      : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)]"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="fb-message"
              className="block text-xs font-medium text-[var(--ny-text-secondary)]"
            >
              Your Feedback
            </label>
            <textarea
              id="fb-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us what worked well or what should be clearer..."
              className="nayora-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3 py-2 text-xs text-[var(--ny-danger-text)]">
              {error}
            </p>
          )}
          {doneMsg && (
            <p className="flex items-center gap-1.5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3 py-2 text-xs text-[var(--ny-accent-text)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{doneMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="nayora-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>Submit Feedback</span>
          </button>
        </form>
      </div>
    </div>
  );
}

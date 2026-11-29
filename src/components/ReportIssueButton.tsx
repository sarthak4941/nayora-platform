"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Flag, Loader2, X } from "lucide-react";

const REPORT_REASONS = [
  { value: "broken_link", label: "Official URL / Portal Link Broken" },
  { value: "wrong_deadline", label: "Deadline Outdated or Closed Early" },
  { value: "wrong_eligibility", label: "Eligibility Criteria Changed" },
  { value: "spam_or_fake", label: "Suspected Fake / Unverified Scheme" },
  { value: "other", label: "Other Issue" },
];

export function ReportIssueButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("wrong_deadline");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setDoneMessage("");
    if (details.trim().length < 10) {
      setError("Please describe the issue (at least 10 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/opportunities/${encodeURIComponent(slug)}/report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            reason,
            details: details.trim(),
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Please sign in first to submit an issue report."
            : data.error || "Failed to send report."
        );
        return;
      }
      setDoneMessage(
        data.message ||
          "Thank you! Our moderation team will inspect this listing."
      );
      setDetails("");
    } catch {
      setError("Network error while sending report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-4">
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setError("");
            setDoneMessage("");
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ny-text-muted)] transition-colors hover:text-[var(--ny-danger-text)]"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>Report Broken Link / Incorrect Info</span>
        </button>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ny-text)]">
              <Flag className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
              Report Listing Issue
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              aria-label="Close report form"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
              Issue Category
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
              Details
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Explain what needs updating (e.g., official circular date, broken URL)..."
              className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
            />
          </div>

          {error && (
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ny-danger-text)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          {doneMessage && (
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ny-accent-text)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{doneMessage}</span>
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="nayora-btn-secondary rounded-lg px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Submit Report</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

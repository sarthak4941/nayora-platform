"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  Check,
  Compass,
  Loader2,
  Trash2,
} from "lucide-react";
import type { EligibilityEvaluation, SavedOpportunityItem } from "@/types";
import { CategoryBadge, DeadlineBadge, EligibilityBadge } from "./StatusBadges";
import { DemoSessionButton } from "./DemoSessionButton";
import { useSession } from "./SessionProvider";

interface SavedWithEval extends SavedOpportunityItem {
  evaluation: EligibilityEvaluation;
  applicationId: string | null;
}

export function SavedOpportunitiesClient({
  initialItems,
  authenticated,
}: {
  initialItems: SavedWithEval[];
  authenticated: boolean;
}) {
  const router = useRouter();
  const { refreshSession } = useSession();
  const [items, setItems] = useState(initialItems);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialItems.map((i) => [i.opportunityId, i.notes]))
  );
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleSaveNote = async (opportunityId: string) => {
    setSavingNoteId(opportunityId);
    setSavedNoticeId(null);
    try {
      const res = await fetch("/api/saved", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opportunityId,
          notes: notesDraft[opportunityId] ?? "",
        }),
      });
      if (res.ok) {
        setSavedNoticeId(opportunityId);
      }
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleRemove = async (opportunityId: string) => {
    setBusyId(opportunityId);
    try {
      const res = await fetch(
        `/api/saved?opportunityId=${encodeURIComponent(opportunityId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setItems((prev) =>
          prev.filter((item) => item.opportunityId !== opportunityId)
        );
        await refreshSession();
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  if (items.length === 0) {
    return (
      <div className="mt-8 nayora-panel rounded-2xl p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
          <Bookmark className="h-5 w-5" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-[var(--ny-text)]">
          No saved opportunities yet
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ny-text-muted)]">
          {authenticated
            ? "Bookmark scholarships, internships, or schemes from Discovery to shortlist them and keep private prep notes."
            : "Browse Opportunity Discovery and click Save on any program — or load the Demo Student account to inspect pre-saved bookmarks."}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/opportunities"
            className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
          >
            <Compass className="h-4 w-4" />
            <span>Explore Opportunities</span>
          </Link>
          {!authenticated && <DemoSessionButton />}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-5">
      {items.map((item) => {
        const { opportunity, evaluation, applicationId } = item;
        return (
          <article key={item.id} className="nayora-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={opportunity.category} />
                  <DeadlineBadge
                    deadline={opportunity.deadline}
                    deadlineType={opportunity.deadlineType}
                  />
                </div>
                <Link
                  href={`/opportunities/${opportunity.slug}`}
                  className="group mt-3 block"
                >
                  <h2 className="font-display text-xl font-bold text-[var(--ny-text)] group-hover:text-[var(--ny-accent-text)]">
                    {opportunity.title}
                  </h2>
                </Link>
                <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                  {opportunity.organization} · {opportunity.locationLabel}
                </p>
              </div>
              <EligibilityBadge status={evaluation.status} />
            </div>

            <p className="mt-3 text-xs text-[var(--ny-text-secondary)]">
              {evaluation.summaryHeadline}
            </p>

            <div className="mt-4 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
              <label
                htmlFor={`note-${opportunity.id}`}
                className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
              >
                Personal Shortlist Note
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  id={`note-${opportunity.id}`}
                  type="text"
                  value={notesDraft[opportunity.id] ?? ""}
                  onChange={(e) =>
                    setNotesDraft((prev) => ({
                      ...prev,
                      [opportunity.id]: e.target.value,
                    }))
                  }
                  placeholder="Add reminder (e.g., request transcript from registrar before Friday)..."
                  className="nayora-input flex-1 rounded-xl px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleSaveNote(opportunity.id)}
                  disabled={savingNoteId === opportunity.id}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-accent-text)] hover:opacity-90"
                >
                  {savingNoteId === opportunity.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : savedNoticeId === opportunity.id ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                  <span>
                    {savedNoticeId === opportunity.id ? "Saved" : "Save Note"}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={`/opportunities/${opportunity.slug}/apply`}
                  className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                >
                  <span>
                    {applicationId ? "Continue Application" : "Apply Now"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>

                <button
                  type="button"
                  onClick={() => handleRemove(opportunity.id)}
                  disabled={busyId === opportunity.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--ny-text-muted)] hover:border-[var(--ny-danger-border)] hover:text-[var(--ny-danger-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>

              <Link
                href={`/opportunities/${opportunity.slug}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
              >
                <span>View Details</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

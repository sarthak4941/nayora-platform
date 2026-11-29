"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Bookmark, Check, Loader2 } from "lucide-react";
import { useSession } from "./SessionProvider";

export function OpportunityActions({
  opportunityId,
  opportunitySlug,
  initialSaved,
  initialApplicationId,
  compact = false,
}: {
  opportunityId: string;
  opportunitySlug?: string;
  initialSaved: boolean;
  initialApplicationId: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, refreshSession } = useSession();
  const [saved, setSaved] = useState(initialSaved);
  const [appId, setAppId] = useState(initialApplicationId);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [startingApp, setStartingApp] = useState(false);
  const [feedback, setFeedback] = useState("");

  const redirectToAuth = (targetPath?: string) => {
    router.push(
      `/auth?next=${encodeURIComponent(targetPath || pathname || "/opportunities")}`
    );
  };

  const handleToggleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      redirectToAuth();
      return;
    }

    setSavingBookmark(true);
    setFeedback("");
    try {
      if (saved) {
        const res = await fetch(
          `/api/saved?opportunityId=${encodeURIComponent(opportunityId)}`,
          { method: "DELETE", credentials: "same-origin" }
        );
        if (res.status === 401) {
          redirectToAuth();
          return;
        }
        if (res.ok) {
          setSaved(false);
          setFeedback("Removed from Saved");
          await refreshSession();
          router.refresh();
        }
      } else {
        const res = await fetch("/api/saved", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ opportunityId }),
        });
        if (res.status === 401) {
          redirectToAuth();
          return;
        }
        if (res.ok) {
          setSaved(true);
          setFeedback("Saved to your shortlist");
          await refreshSession();
          router.refresh();
        }
      }
    } finally {
      setSavingBookmark(false);
    }
  };

  const handleApplyOrContinue = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const applyTarget = opportunitySlug
      ? `/opportunities/${opportunitySlug}/apply`
      : "/applications";

    if (!user) {
      redirectToAuth(applyTarget);
      return;
    }

    if (opportunitySlug) {
      router.push(applyTarget);
      return;
    }

    if (appId) {
      router.push("/applications");
      return;
    }

    setStartingApp(true);
    setFeedback("");
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ opportunityId, priority: "medium" }),
      });
      if (res.status === 401) {
        redirectToAuth();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          application?: { id: string };
        };
        if (data.application?.id) {
          setAppId(data.application.id);
        }
        await refreshSession();
        router.push("/applications");
        router.refresh();
      }
    } finally {
      setStartingApp(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleSave}
          disabled={savingBookmark}
          aria-pressed={saved}
          className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-colors disabled:opacity-50 ${
            compact ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-xs"
          } ${
            saved
              ? "border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
              : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-text)]"
          }`}
        >
          {savingBookmark ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bookmark
              className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`}
            />
          )}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>

        <button
          type="button"
          onClick={handleApplyOrContinue}
          disabled={startingApp}
          className={`inline-flex items-center gap-1.5 rounded-xl font-semibold transition-colors disabled:opacity-50 ${
            compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-xs"
          } ${
            appId
              ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)] hover:opacity-90"
              : "nayora-btn-primary"
          }`}
        >
          {startingApp ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : appId ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <ArrowRight className="h-3.5 w-3.5" />
          )}
          <span>{appId ? "Continue Application" : "Apply Now"}</span>
        </button>
      </div>
      {!compact && feedback && (
        <span className="text-[11px] text-[var(--ny-accent-text)]">
          {feedback}
        </span>
      )}
    </div>
  );
}

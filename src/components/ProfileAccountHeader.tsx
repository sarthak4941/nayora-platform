"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, SlidersHorizontal } from "lucide-react";
import type { UserAccount } from "@/types";
import { useSession } from "./SessionProvider";

function getInitials(displayName: string): string {
  const cleanName = displayName.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const words = cleanName.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  if (words.length === 1 && words[0].length > 0) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return "NY";
}

export function ProfileAccountHeader({ user }: { user: UserAccount }) {
  const router = useRouter();
  const { activateDemoAccount, logout } = useSession();
  const initials = getInitials(user.displayName);

  return (
    <div className="mt-8 nayora-panel flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
      <div className="flex items-center gap-3">
        <div
          aria-label={`${user.displayName} avatar`}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] font-display text-sm font-bold tracking-wide text-[var(--ny-accent-text)]"
        >
          {initials}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-base font-bold text-[var(--ny-text)]">
              {user.displayName}
            </span>
            {user.isDemo && (
              <span className="rounded border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2 py-0.5 font-mono-code text-[10px] font-semibold uppercase tracking-wider text-[var(--ny-gold-text)]">
                Demo Account
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ny-text-muted)]">
            {user.email.endsWith("@phone.nayora.local") && user.phone
              ? user.phone
              : user.email}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/preferences"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Preferences</span>
        </Link>
        {!user.isDemo && (
          <button
            type="button"
            onClick={async () => {
              const ok = await activateDemoAccount();
              if (ok) router.refresh();
            }}
            className="rounded-lg border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ny-gold-text)] hover:opacity-90"
          >
            Switch to Demo Student
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            await logout();
            router.push("/auth");
            router.refresh();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--ny-text-secondary)] hover:border-[var(--ny-danger-border)] hover:text-[var(--ny-danger-text)]"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  FileWarning,
  Sparkles,
  X,
} from "lucide-react";
import type { InAppNotification } from "@/types";
import { useSession } from "./SessionProvider";

export function NotificationBell({
  testId = "notification-bell-button",
}: {
  testId?: string;
} = {}) {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [loaded, setLoaded] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/activity", { credentials: "same-origin" });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: InAppNotification[];
        };
        setItems(data.notifications ?? []);
        setLoaded(true);
      }
    } catch {
      // ignore offline
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadNotifications();
      const onActivityUpdated = () => {
        loadNotifications();
      };
      window.addEventListener("nayora:activity-updated", onActivityUpdated);
      return () =>
        window.removeEventListener("nayora:activity-updated", onActivityUpdated);
    }
    setItems([]);
    setLoaded(false);
    return undefined;
  }, [user, loadNotifications]);

  const handleDismiss = async (notifKey: string) => {
    setItems((prev) => prev.filter((item) => item.id !== notifKey));
    await fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: "dismiss_notification",
        notifKey,
      }),
    }).catch(() => {});
  };

  const handleDismissAll = async () => {
    const keys = items.map((item) => item.id);
    setItems([]);
    await Promise.all(
      keys.map((notifKey) =>
        fetch("/api/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            action: "dismiss_notification",
            notifKey,
          }),
        }).catch(() => {})
      )
    );
  };

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!loaded) loadNotifications();
        }}
        aria-label="In-app deadline alerts and notifications"
        data-testid={testId}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] transition-colors hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
      >
        <Bell className="h-4 w-4" />
        {items.length > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--ny-gold)] px-1 text-[10px] font-bold text-[var(--ny-gold-ink)]">
            {items.length}
          </span>
        )}
      </button>

      {open && (
        <div
          data-testid="notification-popover"
          className="nayora-modal-enter absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-solid)] p-4 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--ny-border)] pb-2.5">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--ny-text)]">
                Smart Alerts & Reminders
              </p>
              <p className="text-[11px] text-[var(--ny-text-muted)]">
                Deadlines, new matches, vault & status alerts
              </p>
            </div>
            <div className="flex items-center gap-2">
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={handleDismissAll}
                  className="text-[11px] font-medium text-[var(--ny-accent-text)] hover:underline"
                >
                  Dismiss all
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                aria-label="Close notifications"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
            {items.length === 0 ? (
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-center">
                <CheckCircle2 className="mx-auto h-5 w-5 text-[var(--ny-accent-text)]" />
                <p className="mt-1.5 text-xs text-[var(--ny-text-secondary)]">
                  All caught up! No urgent alerts within your notification window.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className="flex items-start gap-2 font-semibold text-[var(--ny-text)] hover:text-[var(--ny-accent-text)]"
                    >
                      {item.type === "deadline_soon" ? (
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-gold-text)]" />
                      ) : item.type === "expiring_document" ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-danger-text)]" />
                      ) : item.type === "missing_document" ? (
                        <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-gold-text)]" />
                      ) : item.type === "application_update" ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-accent-text)]" />
                      ) : (
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-accent-text)]" />
                      )}
                      <span>{item.title}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDismiss(item.id)}
                      className="shrink-0 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                      aria-label="Dismiss reminder"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 leading-relaxed text-[var(--ny-text-muted)]">
                    {item.message}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--ny-border)] pt-2.5 text-[11px]">
            <Link
              href="/preferences"
              onClick={() => setOpen(false)}
              className="font-medium text-[var(--ny-accent-text)] hover:underline"
            >
              Adjust alert window
            </Link>
            <Link
              href="/applications"
              onClick={() => setOpen(false)}
              className="font-medium text-[var(--ny-text-secondary)] hover:text-[var(--ny-text)]"
            >
              View Applications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

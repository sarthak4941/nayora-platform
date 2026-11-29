"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  Globe,
  Loader2,
  Palette,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ApplicationDocumentRecord, UserPreferences } from "@/types";
import { THEME_OPTIONS, type LanguageCode, type ThemeId } from "@/lib/theme";
import { useTheme } from "./ThemeProvider";
import { DocumentVaultPanel } from "./DocumentVaultPanel";

export function PreferencesClient({
  initialPreferences,
  initialDocuments,
  authenticated,
}: {
  initialPreferences: UserPreferences;
  initialDocuments: ApplicationDocumentRecord[];
  authenticated: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const [language, setLanguage] = useState<LanguageCode>(
    initialPreferences.language
  );
  const [reminderDays, setReminderDays] = useState<number>(
    initialPreferences.deadlineReminderDays
  );
  const [emailEnabled, setEmailEnabled] = useState<boolean>(
    initialPreferences.emailNotificationsEnabled
  );
  const [inAppEnabled, setInAppEnabled] = useState<boolean>(
    initialPreferences.inAppRemindersEnabled
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [clearedHistory, setClearedHistory] = useState(false);

  const handleSelectTheme = (nextTheme: ThemeId) => {
    setTheme(nextTheme);
    setSavedNotice(
      `Applied "${THEME_OPTIONS.find((t) => t.id === nextTheme)?.name}" theme across the entire platform.`
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice("");
    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          theme,
          language,
          deadlineReminderDays: reminderDays,
          emailNotificationsEnabled: emailEnabled,
          inAppRemindersEnabled: inAppEnabled,
        }),
      });
      if (res.ok) {
        setSavedNotice("Preferences saved and synced across sessions.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleClearSearchHistory = async () => {
    if (!authenticated) return;
    await fetch("/api/activity?type=search_history", {
      method: "DELETE",
      credentials: "same-origin",
    });
    setClearedHistory(true);
  };

  return (
    <div className="mt-8 space-y-8">
      {/* SECTION 1: GLOBAL THEME SYSTEM */}
      <section className="nayora-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
                Global Platform Appearance
              </h2>
              <p className="text-xs text-[var(--ny-text-muted)]">
                Changes the entire NAYORA website immediately without page reload
                and saves across navigation & refreshes.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-1 font-mono-code text-xs text-[var(--ny-text-secondary)]">
            Active: {THEME_OPTIONS.find((t) => t.id === theme)?.name}
          </span>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectTheme(opt.id)}
                data-testid={`pref-theme-card-${opt.id}`}
                aria-pressed={active}
                className={`group text-left rounded-2xl border p-4 transition-all ${
                  active
                    ? "border-[var(--ny-accent)] ring-2 ring-[var(--ny-accent-soft)] bg-[var(--ny-surface-alt)]"
                    : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)]/60 hover:border-[var(--ny-border-strong)]"
                }`}
              >
                {/* Miniature UI Preview Box using authentic swatch palette */}
                <div
                  className="rounded-xl border p-3.5"
                  style={{
                    backgroundColor: opt.previewBg,
                    borderColor: active ? opt.previewAccent : "rgba(128,128,128,0.25)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs font-bold tracking-wider uppercase"
                      style={{ color: opt.previewText }}
                    >
                      NAYORA
                    </span>
                    <span
                      className="h-2.5 w-8 rounded-full"
                      style={{ backgroundColor: opt.previewAccent }}
                    />
                  </div>
                  <div
                    className="mt-3 rounded-lg p-2.5"
                    style={{ backgroundColor: opt.previewSurface }}
                  >
                    <div
                      className="h-2 w-24 rounded"
                      style={{ backgroundColor: opt.previewText, opacity: 0.85 }}
                    />
                    <div
                      className="mt-1.5 h-1.5 w-16 rounded"
                      style={{ backgroundColor: opt.previewSecondary }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="font-display text-base font-bold text-[var(--ny-text)]">
                    {opt.name}
                  </span>
                  {active && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ny-accent)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ny-accent-ink)]">
                      <Check className="h-3 w-3" />
                      Active
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ny-text-muted)]">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: ALERTS & REGIONAL LANGUAGE-READY SETTINGS */}
      <form
        onSubmit={handleSaveSettings}
        className="nayora-panel rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ny-text)]">
              <Bell className="h-4 w-4 text-[var(--ny-gold-text)]" />
              <span>Deadline Alert Window & Notifications</span>
            </div>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Controls when NAYORA flags closing opportunities in your Dashboard
              and Notification Center.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="pref-reminder-days"
                  className="block text-xs font-medium text-[var(--ny-text-secondary)]"
                >
                  Notify me ahead of closing deadlines
                </label>
                <select
                  id="pref-reminder-days"
                  value={reminderDays}
                  onChange={(e) => setReminderDays(Number(e.target.value))}
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                >
                  <option value={3}>3 days before deadline</option>
                  <option value={7}>7 days before deadline (Recommended)</option>
                  <option value={14}>14 days before deadline</option>
                  <option value={30}>30 days before deadline</option>
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[var(--ny-text-secondary)]">
                <input
                  type="checkbox"
                  checked={inAppEnabled}
                  onChange={(e) => setInAppEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--ny-accent)]"
                />
                <span>Show in-app deadline reminders in Navbar & Dashboard</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[var(--ny-text-secondary)]">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--ny-accent)]"
                />
                <span>
                  Enable digest alert preference (saved for future email
                  integration)
                </span>
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ny-text)]">
              <Globe className="h-4 w-4 text-[var(--ny-accent-text)]" />
              <span>Language & India-First Localization</span>
            </div>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              NAYORA uses regional-language-ready copy architecture. Select your
              preferred interface language setting.
            </p>

            <div className="mt-4 space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[var(--ny-text)]">
                    English (India-First Plain Copy)
                  </p>
                  <p className="text-[var(--ny-text-muted)]">
                    Full catalog, glossary, and Copilot support.
                  </p>
                </div>
                <input
                  type="radio"
                  name="pref-lang"
                  value="en"
                  checked={language === "en"}
                  onChange={() => setLanguage("en")}
                  className="h-4 w-4 accent-[var(--ny-accent)]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[var(--ny-text)]">
                    Hindi Glossary & Bilingual Copilot Ready (हिन्दी Preview)
                  </p>
                  <p className="text-[var(--ny-text-muted)]">
                    Preferences stored cleanly for expanding regional packs.
                  </p>
                </div>
                <input
                  type="radio"
                  name="pref-lang"
                  value="hi"
                  checked={language === "hi"}
                  onChange={() => setLanguage("hi")}
                  className="h-4 w-4 accent-[var(--ny-accent)]"
                />
              </label>
            </div>
          </div>
        </div>

        {savedNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--ny-accent-text)]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
          <div className="flex flex-wrap items-center gap-3">
            {authenticated && (
              <button
                type="button"
                onClick={handleClearSearchHistory}
                className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {clearedHistory ? "Search History Cleared" : "Clear Search History"}
                </span>
              </button>
            )}
            <Link
              href="/help"
              className="text-xs font-medium text-[var(--ny-accent-text)] hover:underline"
            >
              Need help or want to share feedback?
            </Link>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Save Alert & Language Settings</span>
          </button>
        </div>
      </form>

      {/* SECTION 3: DOCUMENT VAULT */}
      <DocumentVaultPanel
        initialDocuments={initialDocuments}
        authenticated={authenticated}
      />
    </div>
  );
}

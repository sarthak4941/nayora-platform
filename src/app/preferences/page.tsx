import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { getUserPreferences, listUserDocuments } from "@/lib/repository";
import { THEME_COOKIE_NAME, parseThemeId } from "@/lib/theme";
import { PreferencesClient } from "@/components/PreferencesClient";

export const dynamic = "force-dynamic";

export default async function PreferencesPage() {
  const user = await getSessionUser();
  const cookieStore = await cookies();
  const cookieTheme = parseThemeId(cookieStore.get(THEME_COOKIE_NAME)?.value);

  const preferences = user
    ? getUserPreferences(user.id)
    : {
        userId: "",
        theme: cookieTheme,
        language: "en" as const,
        deadlineReminderDays: 7,
        emailNotificationsEnabled: true,
        inAppRemindersEnabled: true,
        updatedAt: new Date().toISOString(),
      };

  const documents = user ? listUserDocuments(user.id) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Global Workspace Preferences
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Themes, Deadline Alerts & Document Vault
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Customize NAYORA across Dark Premium, Light, or Cream Yellow themes,
          manage deadline reminder windows, and organize reusable application
          documents.
        </p>
      </div>

      <PreferencesClient
        initialPreferences={preferences}
        initialDocuments={documents}
        authenticated={Boolean(user)}
      />
    </div>
  );
}

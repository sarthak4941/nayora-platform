import type { Metadata } from "next";
import React, { Suspense } from "react";
import { cookies } from "next/headers";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import { getSessionUser } from "@/lib/auth";
import {
  getProfileByUserId,
  getUserPreferences,
  listApplications,
  listSavedOpportunities,
} from "@/lib/repository";
import { parseThemeId, THEME_COOKIE_NAME, THEME_STORAGE_KEY } from "@/lib/theme";
import { ThemeProvider } from "@/components/ThemeProvider";
import { SessionProvider } from "@/components/SessionProvider";
import { NayoraBackdrop } from "@/components/NayoraBackdrop";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "NAYORA — Every Potential Deserves an Opportunity",
  description:
    "Intelligent Opportunity Discovery and Access Platform (PS06 — PathBridge). Clear discovery, deterministic eligibility verification, and structured application tracking for every student.",
};

const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(
  THEME_STORAGE_KEY
)};var t=localStorage.getItem(k);if(t==="dark"||t==="light"||t==="cream"){document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t==="dark"?"dark":"light";}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const cookieThemeRaw = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const user = await getSessionUser();
  const dbTheme = user ? getUserPreferences(user.id).theme : undefined;
  const initialTheme = parseThemeId(cookieThemeRaw || dbTheme);
  const profile = user ? getProfileByUserId(user.id) : null;
  const savedCount = user ? listSavedOpportunities(user.id).length : 0;
  const applicationCount = user ? listApplications(user.id).length : 0;

  return (
    <html lang="en" data-theme={initialTheme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="nayora-atmosphere min-h-screen flex flex-col overflow-x-clip text-[var(--ny-text)] antialiased">
        <ThemeProvider
          initialTheme={initialTheme}
          isAuthenticated={Boolean(user)}
        >
          <SessionProvider
            initialUser={user}
            initialProfile={profile}
            initialSavedCount={savedCount}
            initialApplicationCount={applicationCount}
          >
            <NayoraBackdrop />
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-[var(--ny-accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--ny-accent-ink)]"
            >
              Skip to main content
            </a>
            <Suspense
              fallback={
                <div className="h-16 border-b border-[var(--ny-border)] bg-[var(--ny-bg)]" />
              }
            >
              <Navbar />
            </Suspense>
            <main id="main-content" className="flex-1 min-w-0 nayora-enter">
              {children}
            </main>
            <Footer />
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  Bookmark,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquareText,
  Scale,
  SlidersHorizontal,
  UserCircle2,
  X,
} from "lucide-react";
import { NayoraLogo } from "./NayoraLogo";
import { useSession } from "./SessionProvider";
import { ThemeQuickSwitcher } from "./ThemeProvider";
import { NotificationBell } from "./NotificationBell";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Navbar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, savedCount, applicationCount, logout } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  const authNavItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/opportunities", label: "Discover", icon: Compass },
    { href: "/eligibility", label: "My Eligibility", icon: CheckCircle2 },
    { href: "/saved", label: "Saved", icon: Bookmark, badge: savedCount },
    {
      href: "/applications",
      label: "Applications",
      icon: ClipboardCheck,
      badge: applicationCount,
    },
    { href: "/copilot", label: "AI Copilot", icon: MessageSquareText },
    { href: "/profile", label: "My Profile", icon: UserCircle2 },
  ];

  const publicNavItems: NavItem[] = [
    { href: "/opportunities", label: "Discover", icon: Compass },
    {
      href: "/opportunities?category=scholarship",
      label: "Scholarships",
      icon: Award,
    },
    {
      href: "/opportunities?category=internship",
      label: "Internships",
      icon: Briefcase,
    },
    { href: "/how-it-works", label: "How It Works", icon: LayoutDashboard },
    { href: "/about", label: "About", icon: Info },
  ];

  const navItems = user ? authNavItems : publicNavItems;
  const currentCat = searchParams.get("category");

  const isActive = (href: string) => {
    if (href.includes("?category=")) {
      const targetCat = href.split("?category=")[1];
      return pathname === "/opportunities" && currentCat === targetCat;
    }
    if (href === "/opportunities") {
      return (
        pathname === "/opportunities" &&
        currentCat !== "scholarship" &&
        currentCat !== "internship"
      );
    }
    return pathname === href || (href !== "/" && pathname?.startsWith(href + "/"));
  };

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    router.push("/auth");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--ny-border)] bg-[var(--ny-nav-bg)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          title="Go to NAYORA Homepage"
          className="inline-flex shrink-0 cursor-pointer items-center rounded-xl px-1.5 py-1 -ml-1.5 transition-all duration-150 hover:bg-[var(--ny-surface-alt)] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ny-accent)]"
          aria-label="NAYORA Home"
        >
          <NayoraLogo size="sm" />
        </Link>

        {/* Primary Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-0.5 lg:flex"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                  active
                    ? "bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)] font-semibold"
                    : "text-[var(--ny-text-secondary)] hover:bg-[var(--ny-surface-alt)] hover:text-[var(--ny-text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      active
                        ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                        : "bg-[var(--ny-surface-elevated)] text-[var(--ny-text-secondary)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Quick Controls: Theme Switcher + Notifications + Preferences + Session */}
        <div className="hidden items-center gap-2 lg:flex shrink-0">
          <ThemeQuickSwitcher compact />

          {user && <NotificationBell />}

          <Link
            href="/preferences"
            title="Theme, Alerts & Preferences"
            aria-label="Theme and Preferences"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
              pathname === "/preferences"
                ? "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5 pl-1">
              {user.isDemo && (
                <span className="rounded-md border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2 py-0.5 font-mono-code text-[10px] font-semibold uppercase tracking-wide text-[var(--ny-gold-text)]">
                  Demo
                </span>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title={`Signed in as ${user.email} — Sign out`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2.5 text-xs font-medium text-[var(--ny-text-secondary)] hover:border-[var(--ny-danger-border)] hover:text-[var(--ny-danger-text)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/auth"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--ny-text)] hover:border-[var(--ny-accent-border)]"
              >
                <LogIn className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                <span>Sign In</span>
              </Link>
              <Link
                href="/auth?mode=register&next=/onboarding"
                className="nayora-btn-primary inline-flex items-center rounded-xl px-3.5 py-1.5 text-xs"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Quick Controls */}
        <div className="flex items-center gap-2 lg:hidden">
          <ThemeQuickSwitcher compact testIdPrefix="theme-switch-mobile" />
          {user && <NotificationBell testId="notification-bell-mobile" />}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text)]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[var(--ny-border)] bg-[var(--ny-surface-solid)] px-4 py-4 shadow-lg lg:hidden">
          <nav className="grid gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium ${
                    active
                      ? "bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)] font-semibold"
                      : "text-[var(--ny-text-secondary)] hover:bg-[var(--ny-surface-alt)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badge === "number" && item.badge > 0 && (
                    <span className="rounded-full bg-[var(--ny-accent)] px-2 py-0.5 text-xs font-semibold text-[var(--ny-accent-ink)]">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}

            <div className="my-2 border-t border-[var(--ny-border)] pt-2 grid gap-1">
              <Link
                href="/compare"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--ny-text-secondary)] hover:bg-[var(--ny-surface-alt)]"
              >
                <Scale className="h-4 w-4" />
                <span>Compare Opportunities</span>
              </Link>
              <Link
                href="/preferences"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--ny-text-secondary)] hover:bg-[var(--ny-surface-alt)]"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Theme & Preferences</span>
              </Link>
              <Link
                href="/help"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--ny-text-secondary)] hover:bg-[var(--ny-surface-alt)]"
              >
                <MessageSquareText className="h-4 w-4" />
                <span>Help, FAQ & Feedback</span>
              </Link>
            </div>
          </nav>

          <div className="mt-3 border-t border-[var(--ny-border)] pt-3">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--ny-text)]">
                    {user.displayName}
                  </p>
                  <p className="truncate text-[11px] text-[var(--ny-text-muted)]">
                    {user.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ny-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--ny-danger-text)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/auth"
                  onClick={() => setMobileOpen(false)}
                  className="nayora-btn-secondary rounded-xl px-3 py-2.5 text-center text-sm font-medium"
                >
                  Sign In
                </Link>
                <Link
                  href="/onboarding"
                  onClick={() => setMobileOpen(false)}
                  className="nayora-btn-primary rounded-xl px-3 py-2.5 text-center text-sm"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

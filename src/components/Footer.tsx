import React from "react";
import Link from "next/link";
import { NayoraLogo } from "./NayoraLogo";

export function Footer() {
  return (
    <footer className="border-t border-[var(--ny-border)] bg-[var(--ny-bg-deep)] text-[var(--ny-text-muted)]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <NayoraLogo size="md" showTagline />
            <p className="mt-4 max-w-md text-sm leading-relaxed text-[var(--ny-text-secondary)]">
              Every Potential Deserves an Opportunity. Built for students across
              India’s metros, Tier 2/3 towns, and rural districts — unifying
              transparent discovery, explainable eligibility checks, and guided
              application checklists.
            </p>
            <p className="mt-3 text-xs text-[var(--ny-text-muted)]">
              Honest Data Notice: Curated catalog entries are clearly labeled
              demonstration records with transparent source and verification
              dates. No fabricated official links or endorsements.
            </p>
          </div>

          <div>
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ny-text)]">
              Discover Pathways
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  href="/opportunities"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Explore All Opportunities
                </Link>
              </li>
              <li>
                <Link
                  href="/opportunities?category=scholarship"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Scholarships
                </Link>
              </li>
              <li>
                <Link
                  href="/opportunities?category=internship"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Internships
                </Link>
              </li>
              <li>
                <Link
                  href="/opportunities?category=government_scheme"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Government Schemes
                </Link>
              </li>
              <li>
                <Link
                  href="/compare"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Compare Opportunities
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ny-text)]">
              Platform & Workspace
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  href="/how-it-works"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  href="/about"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  About NAYORA
                </Link>
              </li>
              <li>
                <Link
                  href="/preferences"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Theme & Preferences
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Help, FAQ & Feedback
                </Link>
              </li>
              <li>
                <Link
                  href="/auth"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Student Sign In / Register
                </Link>
              </li>
              <li>
                <Link
                  href="/admin"
                  className="transition-colors hover:text-[var(--ny-accent-text)]"
                >
                  Source &amp; Admin Portal
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[var(--ny-border)] pt-6 text-xs text-[var(--ny-text-muted)] sm:flex-row sm:items-center sm:justify-between">
          <p>NAYORA · PS06 PathBridge — Opportunity Access for Every Student</p>
          <p className="font-mono-code">
            Deterministic Eligibility · India-First Student Architecture
          </p>
        </div>
      </div>
    </footer>
  );
}

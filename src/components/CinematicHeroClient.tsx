"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowRight, Compass, Search, Sparkles } from "lucide-react";
import { HeroGateway3D } from "./HeroGateway3D";
import { NayoraLogo } from "./NayoraLogo";

export function CinematicHeroClient({
  totalOpportunities: _totalOpportunities,
  isAuthenticated,
}: {
  totalOpportunities: number;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [entering, setEntering] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const handlePageShow = () => {
      setEntering(false);
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerCinematicEntry = (destination: string) => {
    if (entering) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      router.push(destination);
      return;
    }

    setEntering(true);
    timerRef.current = window.setTimeout(() => {
      router.push(destination);
      window.setTimeout(() => setEntering(false), 1500);
    }, 480);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    const dest = cleaned
      ? `/opportunities?q=${encodeURIComponent(cleaned)}`
      : "/opportunities";
    triggerCinematicEntry(dest);
  };

  return (
    <section
      className="relative isolate flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden border-b border-[var(--ny-border)] px-4 py-16 text-[var(--ny-text)] sm:px-6 lg:px-8"
      aria-label="NAYORA Hero"
    >
      {/* Subtle 3D Architectural Gateway Drafting Arches */}
      <HeroGateway3D entering={entering} />

      {/* Quiet Theme-Matched Entry Veil — zero glowing circles or neon flash */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-50 bg-[var(--ny-bg)] transition-opacity duration-500 ease-out ${
          entering ? "opacity-90" : "opacity-0"
        }`}
      />

      {/* Editorial Foreground */}
      <div
        className={`relative z-10 mx-auto w-full max-w-4xl text-center transition-all duration-500 ease-out ${
          entering
            ? "scale-[1.02] opacity-0 -translate-y-1.5"
            : "scale-100 opacity-100 translate-y-0"
        }`}
      >
        {/* Minimal Editorial Eyebrow Pill */}
        <div className="mx-auto inline-flex items-center gap-2.5 rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-4 py-1.5 shadow-[var(--ny-shadow-sm)]">
          <NayoraLogo showWordmark={false} size="sm" />
          <span
            className="h-3.5 w-px bg-[var(--ny-border-strong)]"
            aria-hidden="true"
          />
          <span className="font-mono-code text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--ny-text-muted)]">
            DISCOVER · PREPARE · ACHIEVE
          </span>
        </div>

        {/* Main Hero Headline */}
        <h1 className="mt-8 font-display text-4xl font-bold leading-[1.06] tracking-tight text-[var(--ny-text)] sm:text-6xl lg:text-[66px]">
          Your Potential Deserves
          <br />
          <span className="relative inline-block text-[var(--ny-text)]">
            An Opportunity.
            <span
              aria-hidden="true"
              className="absolute right-0 -bottom-1 left-0 h-[3px] rounded-full bg-[var(--ny-gold)]"
            />
          </span>
        </h1>

        {/* Supporting Copy */}
        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--ny-text-muted)] sm:text-lg">
          Find scholarships, internships and opportunities that match your
          ambitions. Understand the requirements. Take your next step with
          confidence.
        </p>

        {/* Central Crisp Rounded Search Box */}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Opportunity search"
          className="mx-auto mt-10 max-w-2xl"
        >
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ny-border-strong)] bg-white p-2 shadow-[0_10px_30px_rgba(32,42,50,0.08)] transition-all focus-within:border-[var(--ny-accent)] focus-within:ring-4 focus-within:ring-[var(--ny-accent-soft)] sm:flex-row sm:items-center sm:rounded-full sm:p-2 sm:pl-5">
            <div className="flex flex-1 items-center gap-3 px-2.5 py-1.5 sm:px-0 sm:py-0">
              <Search
                className="h-5 w-5 shrink-0 text-[#66716F]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="What opportunity are you looking for?"
                aria-label="What opportunity are you looking for?"
                data-testid="hero-search-input"
                className="w-full bg-transparent text-sm font-medium text-[#202A32] placeholder:text-[#66716F] focus:outline-none sm:text-base"
              />
            </div>

            <button
              type="submit"
              data-testid="hero-get-opportunities-btn"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--ny-accent)] px-6 py-3.5 text-sm font-semibold text-[var(--ny-accent-ink)] shadow-[var(--ny-shadow-sm)] transition-all duration-150 hover:bg-[var(--ny-accent-hover)] active:scale-[0.98] sm:rounded-full"
            >
              <span>Get Opportunities →</span>
            </button>
          </div>
        </form>

        {/* Quick Intent Chips */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-[var(--ny-text-muted)]">Popular:</span>
          {[
            { label: "Scholarships", href: "/opportunities?category=scholarship" },
            { label: "Internships", href: "/opportunities?category=internship" },
            {
              label: "Government Schemes",
              href: "/opportunities?category=government_scheme",
            },
            { label: "Python / Tech", href: "/opportunities?q=Python" },
          ].map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => triggerCinematicEntry(chip.href)}
              className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-3.5 py-1.5 font-medium text-[var(--ny-text-secondary)] transition-colors hover:border-[var(--ny-accent-border)] hover:bg-[var(--ny-accent-soft)] hover:text-[var(--ny-accent-text)]"
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() =>
              triggerCinematicEntry(isAuthenticated ? "/dashboard" : "/onboarding")
            }
            data-testid="hero-get-started-btn"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-5 py-2.5 text-xs font-semibold text-[var(--ny-accent-text)] transition-all hover:border-[var(--ny-accent)] active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {isAuthenticated
                ? "Enter Student Dashboard"
                : "Get Started — Build Student Profile"}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <Link
            href="/auth"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ny-text-muted)] transition-colors hover:text-[var(--ny-gold-text)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--ny-gold)]" />
            <span>Try Demo Student or Sign In</span>
          </Link>
        </div>
      </div>

      {/* Subtle Scroll Indicator */}
      <a
        href="#explore-opportunities"
        className="relative z-10 mt-12 inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-border)] bg-[var(--ny-surface)] px-3.5 py-1.5 text-[11px] font-medium tracking-wide text-[var(--ny-text-muted)] transition-colors hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
      >
        <span>Scroll to Explore Pathways</span>
        <ArrowDown className="h-3.5 w-3.5" />
      </a>
    </section>
  );
}

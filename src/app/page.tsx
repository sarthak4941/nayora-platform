import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileCheck2,
  GraduationCap,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { CATEGORY_LABELS } from "@/lib/eligibility";
import { getAllOpportunities } from "@/lib/repository";
import type { OpportunityCategory } from "@/types";
import { CinematicHeroClient } from "@/components/CinematicHeroClient";
import { LandingPreview } from "@/components/LandingPreview";
import { ScrollReveal } from "@/components/ScrollReveal";

export const dynamic = "force-dynamic";

const EXPLORE_CATEGORIES: Array<{
  key: OpportunityCategory;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: "scholarship",
    description:
      "Tuition assistance, merit-cum-means grants, and hardware stipends for School, Diploma & Degree students.",
    icon: GraduationCap,
  },
  {
    key: "internship",
    description:
      "Paid remote, hybrid, and workshop apprenticeships for UG, PG, Polytechnic & ITI learners.",
    icon: Briefcase,
  },
  {
    key: "fellowship",
    description:
      "Community innovation micro-grants, rural agritech cohorts, and research residencies.",
    icon: Award,
  },
  {
    key: "competition",
    description:
      "Applied climate forecasting, assistive tech, and civic design student challenges.",
    icon: Trophy,
  },
  {
    key: "government_scheme",
    description:
      "Public welfare stipends, rural STEM support schemes, and youth innovation demonstration grants.",
    icon: Building2,
  },
  {
    key: "skill_development",
    description:
      "Zero-fee technical cohorts and academic writing clinics built for low-bandwidth learning.",
    icon: Layers,
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "Create Your Profile",
    description:
      "Enter education level (School, ITI, Diploma, UG, PG), course, State/UT, and marks once. Sensitive fields remain optional.",
    icon: UserPlus,
  },
  {
    num: "02",
    title: "Discover Opportunities",
    description:
      "Filter across 7 India-first pathways by skills, funding support, remote/on-site delivery, and deadlines.",
    icon: Compass,
  },
  {
    num: "03",
    title: "Check Eligibility",
    description:
      "Inspect deterministic Eligible, Needs More Info, or Not Eligible verdicts with exact criterion-by-criterion clarity.",
    icon: ShieldCheck,
  },
  {
    num: "04",
    title: "Prepare Documents",
    description:
      "Answer opportunity questions, review mandatory vs optional files, and store PDFs/images inside your private Vault.",
    icon: FileCheck2,
  },
  {
    num: "05",
    title: "Track Applications",
    description:
      "Submit inside NAYORA with a Reference ID or prepare external portals cleanly while tracking deadlines & milestones.",
    icon: ClipboardCheck,
  },
];

const WHY_NAYORA_FEATURES = [
  {
    title: "Opportunity Readiness Check",
    tag: "Rule-Verified Engine",
    description:
      "No guessing or black-box probabilities. Every single requirement compares directly against your profile fields.",
    icon: ShieldCheck,
  },
  {
    title: "Document Checklist",
    tag: "Vault + Validation",
    description:
      "Clear mandatory vs optional lists (marksheet, bonafide proof, NOC, income slab docs) with reusable 5 MB file uploads.",
    icon: FileCheck2,
  },
  {
    title: "Next-Step Roadmap",
    tag: "Guided Priorities",
    description:
      "Actionable next steps highlighting closing deadlines, missing profile fields, and unsubmitted drafts.",
    icon: MapPin,
  },
  {
    title: "Application Tracker",
    tag: "9 Lifecycle Stages",
    description:
      "Track preparation from Saved and Ready to Apply through Shortlisted and Selected with complete activity logs.",
    icon: ClipboardCheck,
  },
  {
    title: "AI Opportunity Copilot",
    tag: "Context-Aware Guide",
    description:
      "Ask general NAYORA questions, decode terms like Domicile or DBT, and draft authentic starter responses.",
    icon: Sparkles,
  },
];

export default async function LandingPage() {
  const user = await getSessionUser();
  const opportunities = getAllOpportunities();

  const previewSet = [
    opportunities.find((o) => o.id === "opp-meritbridge-stem-2027"),
    opportunities.find((o) => o.id === "opp-pragati-state-polytechnic-grant"),
    opportunities.find((o) => o.id === "opp-vidyasetu-school-grant"),
  ].filter((o): o is NonNullable<typeof o> => Boolean(o));

  const categoryCounts = opportunities.reduce(
    (acc, opp) => {
      acc[opp.category] = (acc[opp.category] || 0) + 1;
      return acc;
    },
    {} as Record<OpportunityCategory, number>
  );

  return (
    <div>
      {/* HERO SECTION — ARCHITECTURAL PATHWAYS & CENTRAL SEARCH */}
      <CinematicHeroClient
        totalOpportunities={opportunities.length}
        isAuthenticated={Boolean(user)}
      />

      {/* SECTION A — EXPLORE OPPORTUNITIES (Primary Surface Band #FAF9F5) */}
      <section
        id="explore-opportunities"
        className="border-b border-[var(--ny-border)] bg-[var(--ny-surface)] py-16 sm:py-22"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono-code text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ny-accent-text)]">
                  Explore Opportunities
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-4xl">
                  Structured pathways for every student track
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-muted)]">
                  Jump directly into scholarships, paid internships, fellowships,
                  competitions, public schemes, and skill cohorts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/opportunities?category=mentorship"
                  className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
                  <span>Mentorship ({categoryCounts.mentorship || 0})</span>
                </Link>
                <Link
                  href="/opportunities"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ny-accent-text)] hover:underline"
                >
                  <span>All {opportunities.length} listings</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </ScrollReveal>

          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-border)] sm:grid-cols-2 lg:grid-cols-3">
            {EXPLORE_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const count = categoryCounts[cat.key] || 0;
              return (
                <Link
                  key={cat.key}
                  href={`/opportunities?category=${cat.key}`}
                  data-testid={`landing-cat-${cat.key}`}
                  className="group flex flex-col justify-between bg-[var(--ny-bg)] p-6 transition-colors hover:bg-[var(--ny-surface-alt)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface)] text-[var(--ny-accent-text)]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[var(--ny-gold-text)]">
                        {count} {count === 1 ? "listing" : "listings"}
                      </span>
                    </div>
                    <h3 className="mt-5 font-display text-xl font-bold text-[var(--ny-text)] transition-colors group-hover:text-[var(--ny-accent-text)]">
                      {CATEGORY_LABELS[cat.key]}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--ny-text-muted)]">
                      {cat.description}
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ny-accent-text)]">
                    <span>Explore {CATEGORY_LABELS[cat.key]}</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION B — HOW NAYORA WORKS (Open Warm Ivory Canvas #F3F0E7 + Architectural Ledger) */}
      <section className="border-b border-[var(--ny-border)] py-16 sm:py-22">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="max-w-2xl">
              <p className="font-mono-code text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ny-gold-text)]">
                How NAYORA Works
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-4xl">
                Five structured steps from profile to application
              </h2>
              <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
                Stop losing deadlines across scattered PDFs and notices. Every
                stage connects transparently inside one calm student workspace.
              </p>
            </div>
          </ScrollReveal>

          {/* Architectural Step Ledger — Distinct from Category Boxes */}
          <div className="mt-10 rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-surface)]">
            <div className="grid divide-y divide-[var(--ny-border)] lg:grid-cols-5 lg:divide-x lg:divide-y-0">
              {HOW_IT_WORKS_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div key={step.num} className="flex flex-col p-6">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-code text-xs font-bold tracking-wider text-[var(--ny-accent-text)]">
                        STEP {step.num}
                      </span>
                      <Icon
                        className="h-4 w-4 text-[var(--ny-gold-text)]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-4 font-display text-base font-bold text-[var(--ny-text)]">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-muted)]">
                      {step.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Rule Verification Showcase */}
          <ScrollReveal delayMs={100}>
            <div className="mt-12 grid items-center gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3 py-1 font-mono-code text-[11px] font-semibold uppercase text-[var(--ny-accent-text)]">
                  Interactive Preview
                </span>
                <h3 className="font-display text-2xl font-bold text-[var(--ny-text)]">
                  Test real Indian student scenarios right here
                </h3>
                <p className="text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                  Switch between a B.Tech CS undergraduate in Pune, a Polytechnic
                  diploma learner in Nashik, and a rural Class 11 scholar in
                  Sitapur to inspect rule-by-rule eligibility checks.
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <Link
                    href="/eligibility"
                    className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
                  >
                    <span>Open Full Eligibility Checker</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/how-it-works"
                    className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
                  >
                    <span>Architecture Guide</span>
                  </Link>
                </div>
              </div>
              <div className="min-w-0 lg:col-span-7">
                <LandingPreview sampleOpportunities={previewSet} />
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* SECTION C — WHY NAYORA (Secondary Tonal Band #EAE6DC with #FAF9F5 Feature Bento) */}
      <section className="border-b border-[var(--ny-border)] bg-[var(--ny-surface-alt)] py-16 sm:py-22">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="font-mono-code text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ny-accent-text)]">
                  Why NAYORA
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-4xl">
                  Built for clarity, honesty, and completion
                </h2>
              </div>
              <Link
                href="/compare"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ny-gold-text)] hover:underline"
              >
                <span>Compare opportunities side by side →</span>
              </Link>
            </div>
          </ScrollReveal>

          {/* Top Asymmetric Pair + Bottom Three-Column Row */}
          <div className="mt-10 grid gap-5 lg:grid-cols-6">
            {WHY_NAYORA_FEATURES.map((feat, idx) => {
              const Icon = feat.icon;
              const colSpan = idx < 2 ? "lg:col-span-3" : "lg:col-span-2";
              return (
                <ScrollReveal key={feat.title} delayMs={idx * 45} className={colSpan}>
                  <div className="nayora-panel flex h-full flex-col justify-between rounded-2xl p-6">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--ny-text-muted)]">
                          {feat.tag}
                        </span>
                      </div>
                      <h3 className="mt-5 font-display text-lg font-bold text-[var(--ny-text)]">
                        {feat.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                        {feat.description}
                      </p>
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION D — FINAL CTA */}
      <section className="py-16 sm:py-22">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="nayora-panel rounded-3xl p-8 text-center sm:p-14">
              <div className="mx-auto max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-3 py-1 font-mono-code text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-gold-text)]">
                  Every Potential Deserves an Opportunity
                </span>
                <h2 className="mt-4 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-5xl">
                  Your Next Opportunity Starts Here.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[var(--ny-text-muted)] sm:text-base">
                  Explore open scholarships, internships, and schemes tailored
                  for students across India — clear eligibility criteria,
                  zero cluttered guesswork, and guided preparation.
                </p>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                  <Link
                    href="/opportunities"
                    data-testid="final-cta-explore-btn"
                    className="nayora-btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-sm"
                  >
                    <span>Explore Opportunities →</span>
                  </Link>
                  <Link
                    href={user ? "/dashboard" : "/auth?mode=register"}
                    className="nayora-btn-secondary inline-flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-semibold"
                  >
                    <span>
                      {user ? "Go to Dashboard" : "Create Free Account"}
                    </span>
                  </Link>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-6 border-t border-[var(--ny-border)] pt-6 text-xs text-[var(--ny-text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                    Transparent Demonstration Records
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                    Deterministic Eligibility
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
                    Warm Ivory, Light & Dark Themes
                  </span>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
}

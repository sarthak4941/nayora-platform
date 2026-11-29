import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Build One Reusable Profile",
    detail:
      "Save your education level (School, ITI, Diploma/Polytechnic, UG, PG, PhD, or Skill Program), course, State/UT, and marks (CGPA, GPA, or %). Sensitive fields such as family income are strictly optional.",
    icon: UserCheck,
  },
  {
    step: "02",
    title: "Filter With Portal Clarity",
    detail:
      "Narrow opportunities by category (including Government Schemes), skills, paid vs fee-free support, Indian state, remote/on-site format, and deadline window.",
    icon: Compass,
  },
  {
    step: "03",
    title: "Inspect Explainable Eligibility",
    detail:
      "NAYORA checks every explicit criterion deterministically in code. You see Eligible, Not Eligible, or Needs More Info with the exact rule and your matching profile value.",
    icon: ShieldCheck,
  },
  {
    step: "04",
    title: "Complete Multi-Step Apply & Track",
    detail:
      "Complete tailored application questions, upload required PDF/image documents securely in your Document Vault, and submit inside NAYORA or hand off cleanly to external portals.",
    icon: ClipboardCheck,
  },
];

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-8">
        <span className="font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          Platform Guide
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-4xl">
          How NAYORA Connects Students to Verified Pathways
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ny-text-secondary)] sm:text-base">
          NAYORA replaces fragmented PDFs and confusing portal terminology with
          a transparent workflow:{" "}
          <strong className="text-[var(--ny-text)]">
            Profile → Discover → Check Eligibility → Prepare → Apply → Track
          </strong>
          .
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {WORKFLOW_STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.step} className="nayora-panel rounded-2xl p-6">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ny-accent-soft)] font-mono-code text-sm font-bold text-[var(--ny-accent-text)]">
                  {item.step}
                </span>
                <Icon
                  className="h-5 w-5 text-[var(--ny-gold-text)]"
                  aria-hidden="true"
                />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-[var(--ny-text)]">
                {item.title}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                {item.detail}
              </p>
            </div>
          );
        })}
      </div>

      <section className="mt-12 nayora-panel rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-2xl font-bold text-[var(--ny-text)]">
          How Deterministic Eligibility Works
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          AI models can hallucinate rules. In NAYORA, eligibility decisions are
          never delegated to an AI model. Every opportunity defines explicit
          rules evaluated against your saved profile:
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ny-accent-text)]">
              <CheckCircle2 className="h-4 w-4" />
              <span>Eligible</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
              Every mandatory requirement (education track, marks cutoff,
              state/country, income ceiling, age range) is verified as met.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ny-gold-text)]">
              <HelpCircle className="h-4 w-4" />
              <span>Needs More Info</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
              No disqualifier was triggered, but an optional or unprovided field
              (like annual income or CGPA) is missing. NAYORA tells you exactly
              which field unlocks a final answer.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ny-danger-text)]">
              <XCircle className="h-4 w-4" />
              <span>Not Eligible</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
              At least one mandatory rule does not match (for example, an
              opportunity restricted to Postgraduate scholars or a different
              state domicile).
            </p>
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className="nayora-panel rounded-2xl p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
            <Sparkles className="h-4 w-4" />
            <span>Role of NAYORA AI Copilot</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
            NAYORA AI Copilot answers general platform questions, decodes terms like
            Bonafide Certificate or NOC, suggests missing profile fields, and
            helps draft authentic application statements.
          </p>
        </div>

        <div className="nayora-panel rounded-2xl p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-gold-text)]">
            <ClipboardCheck className="h-4 w-4" />
            <span>Honest Application Statuses</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
            Internal Type A submissions issue a NAYORA Reference ID, while
            external Type B portals open with prepared notes without falsely
            claiming automatic portal submission.
          </p>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap gap-3.5">
        <Link
          href="/opportunities"
          className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
        >
          <span>Explore Opportunities</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/onboarding"
          className="nayora-btn-secondary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          <span>Build Your Student Profile</span>
        </Link>
      </div>
    </div>
  );
}

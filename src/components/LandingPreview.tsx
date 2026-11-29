"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { Opportunity, StudentProfile } from "@/types";
import { evaluateEligibility } from "@/lib/eligibility";
import { CategoryBadge, DeadlineBadge, EligibilityBadge } from "./StatusBadges";

interface PersonaOption {
  id: string;
  label: string;
  context: string;
  targetOppId: string;
  profile: StudentProfile;
}

const ARCHETYPE_SAMPLES: PersonaOption[] = [
  {
    id: "sarthak",
    label: "B.Tech CS · Pune",
    context: "3rd Year · Maharashtra · 8.4 CGPA · First-Gen",
    targetOppId: "opp-meritbridge-stem-2027",
    profile: {
      userId: "sample-1",
      fullName: "Sarthak Patel",
      educationLevel: "undergraduate",
      institution: "GCOEP Pune",
      fieldOfStudy: "Computer Science & Engineering",
      yearOfStudy: "3rd Year",
      graduationYear: 2028,
      gpaRaw: 8.4,
      gpaScale: "10.0",
      gpaNormalizedPercent: 84,
      age: 20,
      annualFamilyIncomeInr: null,
      country: "India",
      stateRegion: "Maharashtra",
      district: "Pune",
      city: "Pune",
      cityTier: "tier_1",
      citizenship: "India",
      interests: ["Civic Technology"],
      skills: ["Python", "TypeScript", "SQL"],
      opportunityPreferences: ["scholarship", "internship"],
      firstGeneration: true,
      financialNeedEligible: null,
      underrepresentedStem: null,
      remoteOnly: false,
      onboardingCompleted: true,
      updatedAt: "2026-11-29T00:00:00Z",
    },
  },
  {
    id: "priya",
    label: "Polytechnic · Nashik",
    context: "Diploma Mechanical · Maharashtra · ₹3.2L Income",
    targetOppId: "opp-pragati-state-polytechnic-grant",
    profile: {
      userId: "sample-2",
      fullName: "Priya Patil",
      educationLevel: "diploma_polytechnic",
      institution: "Government Polytechnic Nashik",
      fieldOfStudy: "Mechanical Engineering Diploma",
      yearOfStudy: "2nd Year",
      graduationYear: 2027,
      gpaRaw: 78,
      gpaScale: "100",
      gpaNormalizedPercent: 78,
      age: 19,
      annualFamilyIncomeInr: 320000,
      country: "India",
      stateRegion: "Maharashtra",
      district: "Nashik",
      city: "Nashik",
      cityTier: "tier_2",
      citizenship: "India",
      interests: ["Renewable Energy"],
      skills: ["CAD", "Workshop Tools"],
      opportunityPreferences: ["scholarship", "internship"],
      firstGeneration: true,
      financialNeedEligible: true,
      underrepresentedStem: true,
      remoteOnly: false,
      onboardingCompleted: true,
      updatedAt: "2026-11-29T00:00:00Z",
    },
  },
  {
    id: "rohan",
    label: "Class 11 · Sitapur",
    context: "School Student · Uttar Pradesh · Rural District",
    targetOppId: "opp-vidyasetu-school-grant",
    profile: {
      userId: "sample-3",
      fullName: "Rohan Verma",
      educationLevel: "school",
      institution: "Govt Inter College Sitapur",
      fieldOfStudy: "Science & Mathematics",
      yearOfStudy: "Class 11",
      graduationYear: 2028,
      gpaRaw: 81,
      gpaScale: "100",
      gpaNormalizedPercent: 81,
      age: 16,
      annualFamilyIncomeInr: 240000,
      country: "India",
      stateRegion: "Uttar Pradesh",
      district: "Sitapur",
      city: "Sitapur",
      cityTier: "rural",
      citizenship: "India",
      interests: ["Mathematics", "Education"],
      skills: ["Problem Solving"],
      opportunityPreferences: ["scholarship"],
      firstGeneration: true,
      financialNeedEligible: true,
      underrepresentedStem: null,
      remoteOnly: true,
      onboardingCompleted: true,
      updatedAt: "2026-11-29T00:00:00Z",
    },
  },
];

export function LandingPreview({
  sampleOpportunities,
}: {
  sampleOpportunities: Opportunity[];
}) {
  const [selectedId, setSelectedId] = useState<string>("sarthak");

  const activeSample =
    ARCHETYPE_SAMPLES.find((s) => s.id === selectedId) ?? ARCHETYPE_SAMPLES[0];

  const { opportunity, evaluation } = useMemo(() => {
    const opp =
      sampleOpportunities.find((o) => o.id === activeSample.targetOppId) ??
      sampleOpportunities[0];
    return {
      opportunity: opp,
      evaluation: evaluateEligibility(activeSample.profile, opp),
    };
  }, [activeSample, sampleOpportunities]);

  return (
    <div className="nayora-panel min-w-0 max-w-full overflow-hidden rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ny-border)] pb-3.5">
        <span className="font-mono-code text-[11px] uppercase tracking-[0.14em] text-[var(--ny-text-secondary)]">
          How Eligibility Is Explained
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-0.5 font-mono-code text-[10px] uppercase tracking-wider text-[var(--ny-accent-text)]">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          Rule-Verified
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {ARCHETYPE_SAMPLES.map((sample) => {
          const active = sample.id === activeSample.id;
          return (
            <button
              key={sample.id}
              type="button"
              onClick={() => setSelectedId(sample.id)}
              className={`min-w-0 rounded-xl border px-3 py-2 text-left transition-colors ${
                active
                  ? "border-[var(--ny-accent)] bg-[var(--ny-accent-soft)] text-[var(--ny-text)]"
                  : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-muted)] hover:border-[var(--ny-border-strong)] hover:text-[var(--ny-text)]"
              }`}
            >
              <div className="truncate text-xs font-semibold">
                {sample.label}
              </div>
              <div className="mt-0.5 truncate text-[10px] opacity-85">
                {sample.context}
              </div>
            </button>
          );
        })}
      </div>

      {opportunity && (
        <div className="mt-4 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={opportunity.category} />
              <DeadlineBadge
                deadline={opportunity.deadline}
                deadlineType={opportunity.deadlineType}
              />
            </div>
            <EligibilityBadge status={evaluation.status} />
          </div>

          <h2 className="mt-3 font-display text-base font-bold text-[var(--ny-text)]">
            {opportunity.title}
          </h2>
          <p className="mt-1 text-xs font-medium text-[var(--ny-gold-text)]">
            {opportunity.stipendOrAmountLabel}
          </p>

          <div className="mt-4 space-y-2 border-t border-[var(--ny-border)] pt-3">
            {evaluation.rules.slice(0, 4).map((rule) => (
              <div
                key={rule.ruleId}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="inline-flex min-w-0 items-center gap-2 text-[var(--ny-text-secondary)]">
                  {rule.status === "met" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--ny-accent-text)]" />
                  ) : rule.status === "unmet" ? (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--ny-danger-text)]" />
                  ) : (
                    <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[var(--ny-gold-text)]" />
                  )}
                  <span className="truncate">{rule.label}</span>
                </span>
                <span className="font-mono-code text-[11px] text-[var(--ny-text-muted)]">
                  {rule.studentValueLabel}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ny-border)] pt-3 text-xs">
            <span className="text-[var(--ny-text-muted)]">
              {opportunity.requiredDocuments.length} checklist documents ready
            </span>
            <Link
              href={`/opportunities/${opportunity.slug}`}
              className="inline-flex items-center gap-1 font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              <span>Inspect full checklist</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  EducationLevel,
  GpaScale,
  Opportunity,
  StudentProfile,
} from "@/types";
import {
  EDUCATION_LEVEL_LABELS,
  evaluateEligibility,
  normalizeGpaToPercent,
} from "@/lib/eligibility";
import { INDIAN_STATES_AND_UTS, formatInr } from "@/lib/india-data";
import { CategoryBadge, DeadlineBadge, EligibilityBadge } from "./StatusBadges";
import { useSession } from "./SessionProvider";

type Tri = "yes" | "no" | "unset";

function toTri(v: boolean | null | undefined): Tri {
  if (v === true) return "yes";
  if (v === false) return "no";
  return "unset";
}

function fromTri(t: Tri): boolean | null {
  if (t === "yes") return true;
  if (t === "no") return false;
  return null;
}

export function EligibilityCheckerClient({
  opportunities,
  savedProfile,
  initialSelectedSlug,
}: {
  opportunities: Opportunity[];
  savedProfile: StudentProfile | null;
  initialSelectedSlug?: string;
}) {
  const router = useRouter();
  const { user, refreshSession } = useSession();

  const [educationLevel, setEducationLevel] = useState<EducationLevel | "">(
    savedProfile?.educationLevel || "undergraduate"
  );
  const [fieldOfStudy, setFieldOfStudy] = useState(
    savedProfile?.fieldOfStudy || "Computer Science & Engineering"
  );
  const [yearOfStudy, setYearOfStudy] = useState(
    savedProfile?.yearOfStudy || "3rd Year"
  );
  const [country, setCountry] = useState(savedProfile?.country || "India");
  const [stateRegion, setStateRegion] = useState(
    savedProfile?.stateRegion || "Maharashtra"
  );
  const [age, setAge] = useState(
    savedProfile?.age !== null && savedProfile?.age !== undefined
      ? String(savedProfile.age)
      : "20"
  );
  const [annualIncome, setAnnualIncome] = useState(
    savedProfile?.annualFamilyIncomeInr !== null &&
      savedProfile?.annualFamilyIncomeInr !== undefined
      ? String(savedProfile.annualFamilyIncomeInr)
      : ""
  );
  const [gpaRaw, setGpaRaw] = useState(
    savedProfile?.gpaRaw !== null && savedProfile?.gpaRaw !== undefined
      ? String(savedProfile.gpaRaw)
      : "8.4"
  );
  const [gpaScale, setGpaScale] = useState<GpaScale>(
    savedProfile?.gpaScale || "10.0"
  );
  const [skillsText, setSkillsText] = useState(
    savedProfile?.skills.join(", ") || "Python, TypeScript, SQL"
  );
  const [firstGen, setFirstGen] = useState<Tri>(
    toTri(savedProfile?.firstGeneration)
  );
  const [financialNeed, setFinancialNeed] = useState<Tri>(
    toTri(savedProfile?.financialNeedEligible)
  );
  const [underrepStem, setUnderrepStem] = useState<Tri>(
    toTri(savedProfile?.underrepresentedStem)
  );
  const [remoteOnly, setRemoteOnly] = useState(
    savedProfile?.remoteOnly || false
  );

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    if (initialSelectedSlug) {
      const match = opportunities.find((o) => o.slug === initialSelectedSlug);
      if (match) return match.id;
    }
    return opportunities[0]?.id ?? null;
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");

  const simulatedProfile = useMemo<StudentProfile>(() => {
    const parsedGpa =
      gpaRaw.trim() !== "" && !Number.isNaN(Number(gpaRaw))
        ? Number(gpaRaw)
        : null;
    const parsedAge =
      age.trim() !== "" && !Number.isNaN(Number(age)) ? Number(age) : null;
    const parsedIncome =
      annualIncome.trim() !== "" && !Number.isNaN(Number(annualIncome))
        ? Number(annualIncome)
        : null;
    const skills = skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      userId: savedProfile?.userId || "what-if",
      fullName: savedProfile?.fullName || "Student Explorer",
      educationLevel,
      institution: savedProfile?.institution || "Indian Institution",
      fieldOfStudy,
      yearOfStudy,
      graduationYear: savedProfile?.graduationYear ?? 2028,
      gpaRaw: parsedGpa,
      gpaScale,
      gpaNormalizedPercent: normalizeGpaToPercent(parsedGpa, gpaScale),
      age: parsedAge,
      annualFamilyIncomeInr: parsedIncome,
      country,
      stateRegion,
      district: savedProfile?.district || "",
      city: savedProfile?.city || "",
      cityTier: savedProfile?.cityTier || "",
      citizenship: savedProfile?.citizenship || country,
      interests: savedProfile?.interests || [
        "Artificial Intelligence",
        "Civic Technology",
      ],
      skills,
      opportunityPreferences: savedProfile?.opportunityPreferences || [
        "scholarship",
        "internship",
      ],
      firstGeneration: fromTri(firstGen),
      financialNeedEligible: fromTri(financialNeed),
      underrepresentedStem: fromTri(underrepStem),
      remoteOnly,
      onboardingCompleted: true,
      updatedAt: new Date().toISOString(),
    };
  }, [
    savedProfile,
    educationLevel,
    fieldOfStudy,
    yearOfStudy,
    country,
    stateRegion,
    age,
    annualIncome,
    gpaRaw,
    gpaScale,
    skillsText,
    firstGen,
    financialNeed,
    underrepStem,
    remoteOnly,
  ]);

  const evaluated = useMemo(() => {
    return opportunities
      .map((opp) => ({
        opportunity: opp,
        evaluation: evaluateEligibility(simulatedProfile, opp),
      }))
      .sort((a, b) => {
        const w = { eligible: 3, needs_more_info: 2, not_eligible: 1 };
        const diff = w[b.evaluation.status] - w[a.evaluation.status];
        if (diff !== 0) return diff;
        return b.evaluation.matchScore - a.evaluation.matchScore;
      });
  }, [opportunities, simulatedProfile]);

  const counts = useMemo(() => {
    return {
      eligible: evaluated.filter((e) => e.evaluation.status === "eligible")
        .length,
      needs_more_info: evaluated.filter(
        (e) => e.evaluation.status === "needs_more_info"
      ).length,
      not_eligible: evaluated.filter(
        (e) => e.evaluation.status === "not_eligible"
      ).length,
    };
  }, [evaluated]);

  const visibleResults = useMemo(() => {
    if (statusFilter === "all") return evaluated;
    return evaluated.filter((e) => e.evaluation.status === statusFilter);
  }, [evaluated, statusFilter]);

  const handleResetToSaved = () => {
    if (!savedProfile) return;
    setEducationLevel(savedProfile.educationLevel);
    setFieldOfStudy(savedProfile.fieldOfStudy);
    setYearOfStudy(savedProfile.yearOfStudy);
    setCountry(savedProfile.country);
    setStateRegion(savedProfile.stateRegion);
    setAge(savedProfile.age !== null ? String(savedProfile.age) : "");
    setAnnualIncome(
      savedProfile.annualFamilyIncomeInr !== null
        ? String(savedProfile.annualFamilyIncomeInr)
        : ""
    );
    setGpaRaw(savedProfile.gpaRaw !== null ? String(savedProfile.gpaRaw) : "");
    setGpaScale(savedProfile.gpaScale);
    setSkillsText(savedProfile.skills.join(", "));
    setFirstGen(toTri(savedProfile.firstGeneration));
    setFinancialNeed(toTri(savedProfile.financialNeedEligible));
    setUnderrepStem(toTri(savedProfile.underrepresentedStem));
    setRemoteOnly(savedProfile.remoteOnly);
    setSaveMessage("");
    setSaveError("");
  };

  const handleSaveToProfile = async () => {
    if (!user) {
      router.push("/auth?next=/eligibility");
      return;
    }

    setSavingProfile(true);
    setSaveMessage("");
    setSaveError("");
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: savedProfile?.fullName || user.displayName,
          educationLevel,
          institution: savedProfile?.institution || "My Institution",
          fieldOfStudy: fieldOfStudy || "General Studies",
          yearOfStudy,
          graduationYear: savedProfile?.graduationYear ?? null,
          gpaRaw: gpaRaw.trim() ? Number(gpaRaw) : null,
          gpaScale,
          age: age.trim() ? Number(age) : null,
          annualFamilyIncomeInr: annualIncome.trim()
            ? Number(annualIncome)
            : null,
          country: country || "India",
          stateRegion,
          district: savedProfile?.district || "",
          city: savedProfile?.city || "",
          cityTier: savedProfile?.cityTier || "",
          citizenship: savedProfile?.citizenship || country || "India",
          interests: savedProfile?.interests || [],
          skills: skillsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          opportunityPreferences: savedProfile?.opportunityPreferences || [
            "scholarship",
            "internship",
          ],
          firstGeneration: fromTri(firstGen),
          financialNeedEligible: fromTri(financialNeed),
          underrepresentedStem: fromTri(underrepStem),
          remoteOnly,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setSaveError(data.error || "Could not save profile changes.");
        return;
      }
      await refreshSession();
      router.refresh();
      setSaveMessage("Saved these criteria directly to your Student Profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-12">
      {/* Left Interactive Criteria Sandbox */}
      <aside className="lg:col-span-4">
        <div className="nayora-panel sticky top-20 rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-[var(--ny-border)] pb-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
              <ShieldCheck className="h-4 w-4" />
              <span>Criteria Controls</span>
            </div>
            {savedProfile && (
              <button
                type="button"
                onClick={handleResetToSaved}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ny-text-muted)] hover:text-[var(--ny-accent-text)]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[var(--ny-text-muted)]">
            {savedProfile
              ? "Pre-filled from your saved profile. Test changes below to see how deterministic rules respond."
              : "Test India-first criteria below or sign in to save your permanent student profile."}
          </p>

          <div className="mt-4 space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-[var(--ny-text-secondary)]">
                Education Level
              </label>
              <select
                value={educationLevel}
                onChange={(e) =>
                  setEducationLevel(e.target.value as EducationLevel | "")
                }
                className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
              >
                <option value="">Unspecified</option>
                {Object.entries(EDUCATION_LEVEL_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[var(--ny-text-secondary)]">
                  State / UT
                </label>
                <select
                  value={stateRegion}
                  onChange={(e) => setStateRegion(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2.5 py-2 text-xs text-[var(--ny-text)]"
                >
                  <option value="">Unspecified</option>
                  {INDIAN_STATES_AND_UTS.filter((s) => s !== "Pan-India").map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ny-text-secondary)]">
                  Country
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="India"
                  className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[var(--ny-text-secondary)]">
                  Class / Year
                </label>
                <input
                  type="text"
                  value={yearOfStudy}
                  onChange={(e) => setYearOfStudy(e.target.value)}
                  placeholder="3rd Year"
                  className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--ny-text-secondary)]">
                  Age (Optional)
                </label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="e.g., 20"
                  className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[var(--ny-text-secondary)]">
                Course / Field of Study
              </label>
              <input
                type="text"
                value={fieldOfStudy}
                onChange={(e) => setFieldOfStudy(e.target.value)}
                placeholder="Computer Science & Engineering"
                className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[var(--ny-text-secondary)]">
                Academic Score (leave empty to test “Needs More Info”)
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={gpaRaw}
                  onChange={(e) => setGpaRaw(e.target.value)}
                  placeholder="Score"
                  className="rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
                />
                <select
                  value={gpaScale}
                  onChange={(e) => setGpaScale(e.target.value as GpaScale)}
                  className="rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
                >
                  <option value="10.0">10.0 CGPA</option>
                  <option value="100">Percentage %</option>
                  <option value="4.0">4.0 GPA</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[var(--ny-text-secondary)]">
                Annual Family Income in INR (Optional)
              </label>
              <input
                type="number"
                step="10000"
                value={annualIncome}
                onChange={(e) => setAnnualIncome(e.target.value)}
                placeholder="e.g., 400000 (for ₹4,00,000)"
                className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
              />
              {annualIncome.trim() && !Number.isNaN(Number(annualIncome)) && (
                <p className="mt-1 font-mono-code text-[10px] text-[var(--ny-accent-text)]">
                  {formatInr(Number(annualIncome))} / yr
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-[var(--ny-text-secondary)]">
                Skills (comma separated)
              </label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="Python, TypeScript, SQL"
                className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs text-[var(--ny-text)]"
              />
            </div>

            <div className="space-y-2 border-t border-[var(--ny-border)] pt-3">
              {(
                [
                  { label: "First-Gen Student", val: firstGen, set: setFirstGen },
                  {
                    label: "Financial Need Eligible",
                    val: financialNeed,
                    set: setFinancialNeed,
                  },
                  {
                    label: "Underrepresented STEM",
                    val: underrepStem,
                    set: setUnderrepStem,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-[var(--ny-text-secondary)]">{item.label}</span>
                  <div className="flex gap-1">
                    {(["yes", "no", "unset"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => item.set(opt)}
                        className={`rounded px-2 py-1 text-[11px] font-semibold capitalize ${
                          item.val === opt
                            ? opt === "yes"
                              ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                              : "bg-[var(--ny-surface-elevated)] text-[var(--ny-text)]"
                            : "border border-[var(--ny-border)] text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                        }`}
                      >
                        {opt === "unset" ? "Skip" : opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <label className="flex cursor-pointer items-center justify-between pt-1">
                <span className="text-[var(--ny-text-secondary)]">Remote-only preference</span>
                <input
                  type="checkbox"
                  checked={remoteOnly}
                  onChange={(e) => setRemoteOnly(e.target.checked)}
                  className="h-4 w-4 accent-[var(--ny-accent)]"
                />
              </label>
            </div>
          </div>

          {saveMessage && (
            <p className="mt-3 rounded bg-[var(--ny-accent-soft)] p-2 text-[11px] text-[var(--ny-accent-text)]">
              {saveMessage}
            </p>
          )}
          {saveError && (
            <p className="mt-3 rounded bg-[var(--ny-danger-soft)] p-2 text-[11px] text-[var(--ny-danger-text)]">
              {saveError}
            </p>
          )}

          <button
            type="button"
            onClick={handleSaveToProfile}
            disabled={savingProfile}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[var(--ny-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--ny-accent-ink)] hover:bg-[var(--ny-accent-hover)] disabled:opacity-60"
          >
            {savingProfile ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>
              {user
                ? "Save Changes to My Profile"
                : "Sign In to Save Changes"}
            </span>
          </button>
        </div>
      </aside>

      {/* Right Evaluation Ledger */}
      <div className="min-w-0 lg:col-span-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "all"
                ? "border-[var(--ny-accent-border)] bg-[var(--ny-surface)]"
                : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] hover:border-[var(--ny-border-strong)]"
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-[var(--ny-text-muted)]">
              All Evaluated
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--ny-text)]">
              {evaluated.length}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("eligible")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "eligible"
                ? "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)]"
                : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] hover:border-[var(--ny-accent-border)]"
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-[var(--ny-accent-text)]">
              Eligible
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--ny-accent-text)]">
              {counts.eligible}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("needs_more_info")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "needs_more_info"
                ? "border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)]"
                : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] hover:border-[var(--ny-gold-border)]"
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-[var(--ny-gold-text)]">
              Needs Info
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--ny-gold-text)]">
              {counts.needs_more_info}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("not_eligible")}
            className={`rounded-xl border p-3.5 text-left transition-colors ${
              statusFilter === "not_eligible"
                ? "border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)]"
                : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] hover:border-[var(--ny-danger-border)]"
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-[var(--ny-danger-text)]">
              Not Eligible
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--ny-danger-text)]">
              {counts.not_eligible}
            </div>
          </button>
        </div>

        <div className="mt-6 space-y-4">
          {visibleResults.map(({ opportunity, evaluation }) => {
            const expanded = expandedId === opportunity.id;
            return (
              <div
                key={opportunity.id}
                className="nayora-panel overflow-hidden rounded-xl"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(expanded ? null : opportunity.id)
                  }
                  className="flex w-full items-start justify-between gap-4 p-5 text-left transition-colors hover:bg-[var(--ny-surface-alt)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CategoryBadge category={opportunity.category} />
                      <DeadlineBadge
                        deadline={opportunity.deadline}
                        deadlineType={opportunity.deadlineType}
                      />
                    </div>
                    <h2 className="mt-2.5 font-display text-base font-bold text-[var(--ny-text)] sm:text-lg">
                      {opportunity.title}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                      {evaluation.summaryHeadline}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <EligibilityBadge status={evaluation.status} />
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-[var(--ny-text-muted)]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[var(--ny-text-muted)]" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-5">
                    <p className="text-xs leading-relaxed text-[var(--ny-text-secondary)]">
                      {evaluation.plainExplanation}
                    </p>

                    <div className="mt-4 space-y-2.5">
                      {evaluation.rules.map((rule) => (
                        <div
                          key={rule.ruleId}
                          className="flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-[var(--ny-border)] bg-[var(--ny-input)] p-3 sm:flex-row sm:items-start"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            {rule.status === "met" ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                            ) : rule.status === "unmet" ? (
                              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-danger-text)]" />
                            ) : (
                              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-gold-text)]" />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--ny-text)] break-words">
                                {rule.label}{" "}
                                <span className="font-mono-code text-[10px] uppercase text-[var(--ny-text-muted)]">
                                  ({rule.severity})
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--ny-text-muted)] break-words">
                                {rule.plainExplanation}
                              </div>
                            </div>
                          </div>

                          <div className="min-w-0 sm:max-w-[45%] sm:text-right font-mono-code text-[11px] break-words">
                            <div className="text-[var(--ny-text-secondary)]">
                              {rule.studentValueLabel}
                            </div>
                            <div className="text-[10px] text-[var(--ny-text-muted)] break-words">
                              Req: {rule.expectedValueLabel}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2">
                      <Link
                        href={`/copilot?opportunity=${encodeURIComponent(
                          opportunity.slug
                        )}`}
                        className="text-xs font-semibold text-[var(--ny-gold-text)] hover:underline"
                      >
                        Ask Copilot to explain requirements →
                      </Link>
                      <Link
                        href={`/opportunities/${opportunity.slug}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ny-accent)] px-4 py-2 text-xs font-semibold text-[var(--ny-accent-ink)]"
                      >
                        <span>Open Opportunity Details</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

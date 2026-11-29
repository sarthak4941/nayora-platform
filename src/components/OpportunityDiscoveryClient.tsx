"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Filter,
  History,
  IndianRupee,
  MapPin,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type {
  EducationLevel,
  EligibilityEvaluation,
  FinancialBenefitType,
  Opportunity,
  OpportunityCategory,
  SearchHistoryItem,
} from "@/types";
import { CATEGORY_LABELS, EDUCATION_LEVEL_LABELS } from "@/lib/eligibility";
import {
  COURSE_FILTER_OPTIONS,
  FINANCIAL_BENEFIT_LABELS,
  INDIAN_STATES_AND_UTS,
  LIFECYCLE_STATUS_LABELS,
  getOpportunityLifecycleStatus,
} from "@/lib/india-data";
import {
  ApplicationTypeBadge,
  CategoryBadge,
  DeadlineBadge,
  DemoDataBadge,
  EligibilityBadge,
} from "./StatusBadges";
import { OpportunityActions } from "./OpportunityActions";
import { DemoSessionButton } from "./DemoSessionButton";

export interface DiscoveryItem {
  opportunity: Opportunity;
  evaluation: EligibilityEvaluation;
  isSaved: boolean;
  applicationId: string | null;
}

export interface DiscoveryFilterState {
  q: string;
  category: string;
  educationLevel: string;
  course: string;
  state: string;
  locationMode: string;
  benefitType: string;
  deadline: string;
  status: string;
  eligibility: string;
  paid: string;
  skill: string;
  appType: string;
  sort: string;
}

const ALL_CATEGORIES: Array<OpportunityCategory> = [
  "scholarship",
  "internship",
  "fellowship",
  "competition",
  "government_scheme",
  "mentorship",
  "skill_development",
];

export function OpportunityDiscoveryClient({
  initialItems,
  hasProfile,
  authenticated = false,
  initialSearchHistory = [],
  initialFilters,
}: {
  initialItems: DiscoveryItem[];
  hasProfile: boolean;
  authenticated?: boolean;
  initialSearchHistory?: SearchHistoryItem[];
  initialFilters: DiscoveryFilterState;
}) {
  const [filters, setFilters] = useState<DiscoveryFilterState>(initialFilters);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [recentSearches, setRecentSearches] =
    useState<SearchHistoryItem[]>(initialSearchHistory);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const availableSkills = useMemo(() => {
    const set = new Set<string>();
    for (const item of initialItems) {
      for (const s of item.opportunity.skillsRequired ?? []) {
        set.add(s);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [initialItems]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: initialItems.length };
    for (const c of ALL_CATEGORIES) counts[c] = 0;
    for (const item of initialItems) {
      counts[item.opportunity.category] =
        (counts[item.opportunity.category] || 0) + 1;
    }
    return counts;
  }, [initialItems]);

  const setFilter = <K extends keyof DiscoveryFilterState>(
    key: K,
    val: DiscoveryFilterState[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
  };

  const resetAllFilters = () => {
    setFilters({
      q: "",
      category: "all",
      educationLevel: "all",
      course: "all",
      state: "all",
      locationMode: "all",
      benefitType: "all",
      deadline: "all",
      status: "all",
      eligibility: "all",
      paid: "all",
      skill: "all",
      appType: "all",
      sort: "best_match",
    });
  };

  const handleSearchCommit = async () => {
    const q = filters.q.trim();
    if (!authenticated || q.length < 2) return;
    fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: "record_search",
        query: q,
        category: filters.category !== "all" ? filters.category : null,
      }),
    }).catch(() => {});

    setRecentSearches((prev) => {
      const next = prev.filter((x) => x.query.toLowerCase() !== q.toLowerCase());
      return [
        {
          id: `local-${Date.now()}`,
          query: q,
          category: filters.category !== "all" ? filters.category : null,
          createdAt: new Date().toISOString(),
        },
        ...next,
      ].slice(0, 6);
    });
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const filtered = useMemo(() => {
    const now = new Date("2026-11-29T00:00:00Z").getTime();
    const q = filters.q.trim().toLowerCase();

    const out = initialItems.filter(({ opportunity, evaluation }) => {
      if (q) {
        const hay = [
          opportunity.title,
          opportunity.organization,
          opportunity.summary,
          opportunity.description,
          opportunity.whoCanApply,
          opportunity.locationLabel,
          opportunity.stipendOrAmountLabel,
          ...(opportunity.skillsRequired ?? []),
          ...opportunity.eligibleRegions,
          ...opportunity.eligibleStates,
          ...opportunity.eligibleCourses,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filters.category !== "all" && opportunity.category !== filters.category) {
        return false;
      }

      if (filters.educationLevel !== "all") {
        const edRule = opportunity.rules.find(
          (r) => r.ruleKey === "education_level"
        );
        if (
          edRule &&
          Array.isArray(edRule.expectedValues) &&
          !edRule.expectedValues.includes(filters.educationLevel)
        ) {
          return false;
        }
      }

      if (filters.course !== "all") {
        const matchesCourse =
          opportunity.eligibleCourses.includes("All Disciplines") ||
          opportunity.eligibleCourses.some(
            (c) => c.toLowerCase() === filters.course.toLowerCase()
          );
        if (!matchesCourse) return false;
      }

      if (filters.state !== "all") {
        const matchesState =
          opportunity.eligibleStates.includes("Pan-India") ||
          opportunity.eligibleStates.some(
            (s) => s.toLowerCase() === filters.state.toLowerCase()
          );
        if (!matchesState) return false;
      }

      if (
        filters.locationMode !== "all" &&
        opportunity.locationMode !== filters.locationMode
      ) {
        return false;
      }

      if (
        filters.benefitType !== "all" &&
        opportunity.financialBenefitType !== filters.benefitType
      ) {
        return false;
      }

      if (filters.paid === "paid" && !opportunity.isPaid) return false;
      if (filters.paid === "free" && opportunity.isPaid) return false;

      if (filters.skill !== "all") {
        const hasSkill = (opportunity.skillsRequired ?? []).some((s) =>
          s.toLowerCase().includes(filters.skill.toLowerCase())
        );
        if (!hasSkill) return false;
      }

      if (
        filters.appType !== "all" &&
        opportunity.applicationType !== filters.appType
      ) {
        return false;
      }

      if (filters.deadline !== "all") {
        if (filters.deadline === "rolling") {
          if (opportunity.deadlineType !== "rolling") return false;
        } else {
          if (opportunity.deadlineType === "rolling") return false;
          const diffDays =
            (new Date(opportunity.deadline + "T00:00:00Z").getTime() - now) /
            (1000 * 60 * 60 * 24);
          if (filters.deadline === "14_days" && diffDays > 14) return false;
          if (filters.deadline === "30_days" && diffDays > 30) return false;
          if (filters.deadline === "60_days" && diffDays > 60) return false;
        }
      }

      if (filters.status !== "all") {
        if (getOpportunityLifecycleStatus(opportunity) !== filters.status) {
          return false;
        }
      }

      if (
        filters.eligibility !== "all" &&
        evaluation.status !== filters.eligibility
      ) {
        return false;
      }

      return true;
    });

    out.sort((a, b) => {
      if (filters.sort === "recent") {
        return (b.opportunity.publishedAt || "").localeCompare(
          a.opportunity.publishedAt || ""
        );
      }
      if (filters.sort === "deadline_soon") {
        if (
          a.opportunity.deadlineType === "rolling" &&
          b.opportunity.deadlineType !== "rolling"
        )
          return 1;
        if (
          b.opportunity.deadlineType === "rolling" &&
          a.opportunity.deadlineType !== "rolling"
        )
          return -1;
        return a.opportunity.deadline.localeCompare(b.opportunity.deadline);
      }
      if (filters.sort === "title_asc") {
        return a.opportunity.title.localeCompare(b.opportunity.title);
      }
      const weight = { eligible: 3, needs_more_info: 2, not_eligible: 1 };
      const diff = weight[b.evaluation.status] - weight[a.evaluation.status];
      if (diff !== 0) return diff;
      return b.evaluation.matchScore - a.evaluation.matchScore;
    });

    return out;
  }, [initialItems, filters]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: keyof DiscoveryFilterState; label: string }> = [];
    if (filters.q.trim()) chips.push({ key: "q", label: `Search: "${filters.q}"` });
    if (filters.category !== "all") {
      chips.push({
        key: "category",
        label:
          CATEGORY_LABELS[filters.category as OpportunityCategory] ||
          filters.category,
      });
    }
    if (filters.educationLevel !== "all") {
      chips.push({
        key: "educationLevel",
        label:
          EDUCATION_LEVEL_LABELS[
            filters.educationLevel as EducationLevel
          ]?.split(" (")[0] || filters.educationLevel,
      });
    }
    if (filters.state !== "all") {
      chips.push({ key: "state", label: `State: ${filters.state}` });
    }
    if (filters.locationMode !== "all") {
      chips.push({
        key: "locationMode",
        label: `Mode: ${filters.locationMode}`,
      });
    }
    if (filters.paid !== "all") {
      chips.push({
        key: "paid",
        label: filters.paid === "paid" ? "Paid / Grant" : "Free / Zero Fee",
      });
    }
    if (filters.skill !== "all") {
      chips.push({ key: "skill", label: `Skill: ${filters.skill}` });
    }
    if (filters.appType !== "all") {
      chips.push({
        key: "appType",
        label:
          filters.appType === "internal_nayora"
            ? "Apply in NAYORA"
            : "External Portal",
      });
    }
    if (filters.deadline !== "all") {
      chips.push({
        key: "deadline",
        label:
          filters.deadline === "rolling"
            ? "Rolling Intake"
            : `Deadline <= ${filters.deadline.replace("_days", " days")}`,
      });
    }
    if (filters.eligibility !== "all") {
      chips.push({
        key: "eligibility",
        label:
          filters.eligibility === "eligible"
            ? "Eligible Only"
            : filters.eligibility === "needs_more_info"
              ? "Needs More Info"
              : "Not Eligible",
      });
    }
    if (filters.course !== "all") {
      chips.push({ key: "course", label: `Course: ${filters.course}` });
    }
    if (filters.benefitType !== "all") {
      chips.push({
        key: "benefitType",
        label:
          FINANCIAL_BENEFIT_LABELS[
            filters.benefitType as FinancialBenefitType
          ] || filters.benefitType,
      });
    }
    if (filters.status !== "all") {
      chips.push({
        key: "status",
        label: `Status: ${filters.status.replace("_", " ")}`,
      });
    }
    return chips;
  }, [filters]);

  return (
    <div className="mt-8 space-y-6">
      {!hasProfile && (
        <div className="nayora-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div>
            <p className="font-display text-base font-bold text-[var(--ny-text)]">
              Want automatic eligibility badges calibrated to your profile?
            </p>
            <p className="mt-1 text-xs text-[var(--ny-text-secondary)]">
              Add your education track, State, and academic score once — or load
              the pre-filled Indian Demo Student instantly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/onboarding"
              className="nayora-btn-primary rounded-xl px-4 py-2 text-xs"
            >
              Build Profile
            </Link>
            <DemoSessionButton label="Load Demo Student" />
          </div>
        </div>
      )}

      {/* Interactive 7-Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter("category", "all")}
          className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
            filters.category === "all"
              ? "border-[var(--ny-accent)] bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
              : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] hover:text-[var(--ny-text)]"
          }`}
        >
          All Pathways ({categoryCounts.all})
        </button>
        {ALL_CATEGORIES.map((cat) => {
          const active = filters.category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter("category", active ? "all" : cat)}
              data-testid={`cat-tab-${cat}`}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                active
                  ? "border-[var(--ny-accent)] bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                  : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-text)]"
              }`}
            >
              {CATEGORY_LABELS[cat]} ({categoryCounts[cat] || 0})
            </button>
          );
        })}
      </div>

      {/* Search & Structured Filter Controls */}
      <div className="nayora-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => setFilter("q", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearchCommit();
              }}
              onBlur={handleSearchCommit}
              placeholder="Search titles, Python/CAD skills, state, ITI, B.Tech, stipend, scheme..."
              aria-label="Search opportunities"
              className="nayora-input w-full rounded-xl py-2.5 pr-4 pl-10 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
              <span>
                {showAdvancedFilters ? "Hide Extra Filters" : "More Filters"}
              </span>
            </button>

            <button
              type="button"
              onClick={resetAllFilters}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear Filters</span>
            </button>
          </div>
        </div>

        {/* Search History Chips */}
        {recentSearches.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-[var(--ny-text-muted)]">
              <History className="h-3 w-3" />
              Recent:
            </span>
            {recentSearches.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter("q", item.query)}
                className="rounded-full border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-2.5 py-0.5 text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]"
              >
                {item.query}
              </button>
            ))}
          </div>
        )}

        {/* Primary Filter Row */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="f-edu"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Education Level
            </label>
            <select
              id="f-edu"
              value={filters.educationLevel}
              onChange={(e) => setFilter("educationLevel", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Education Levels</option>
              {(
                Object.entries(EDUCATION_LEVEL_LABELS) as Array<
                  [EducationLevel, string]
                >
              ).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="f-state"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              State / Location
            </label>
            <select
              id="f-state"
              value={filters.state}
              onChange={(e) => setFilter("state", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All India & States</option>
              {INDIAN_STATES_AND_UTS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="f-mode"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Remote / On-site
            </label>
            <select
              id="f-mode"
              value={filters.locationMode}
              onChange={(e) => setFilter("locationMode", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Delivery Modes</option>
              <option value="remote">Remote / Online</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site / Campus</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="f-elig"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Eligibility
            </label>
            <select
              id="f-elig"
              value={filters.eligibility}
              onChange={(e) => setFilter("eligibility", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Outcomes</option>
              <option value="eligible">Eligible</option>
              <option value="needs_more_info">Needs More Info</option>
              <option value="not_eligible">Not Eligible</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="f-sort"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Sort Results
            </label>
            <select
              id="f-sort"
              value={filters.sort}
              onChange={(e) => setFilter("sort", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="best_match">Best Relevance & Match</option>
              <option value="deadline_soon">Nearest Closing Deadline</option>
              <option value="recent">Recently Added</option>
              <option value="title_asc">Title (A → Z)</option>
            </select>
          </div>
        </div>

        {/* Extended Filters Row (Paid/Free, Skills, Deadline, Type, Course, Benefit) */}
        <div
          className={`mt-3 grid gap-3 border-t border-[var(--ny-border)] pt-3 sm:grid-cols-2 lg:grid-cols-5 ${
            showAdvancedFilters ? "" : "lg:grid"
          }`}
        >
          <div>
            <label
              htmlFor="f-paid"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Paid / Unpaid
            </label>
            <select
              id="f-paid"
              value={filters.paid}
              onChange={(e) => setFilter("paid", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All (Paid & Free)</option>
              <option value="paid">Paid / Stipend / Grant</option>
              <option value="free">Free Cohort / Mentorship</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="f-skill"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Skills Required
            </label>
            <select
              id="f-skill"
              value={filters.skill}
              onChange={(e) => setFilter("skill", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Skills</option>
              {availableSkills.map((sk) => (
                <option key={sk} value={sk}>
                  {sk}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="f-deadline"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Deadline Window
            </label>
            <select
              id="f-deadline"
              value={filters.deadline}
              onChange={(e) => setFilter("deadline", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">Any Deadline</option>
              <option value="14_days">Closing in 14 Days</option>
              <option value="30_days">Closing in 30 Days</option>
              <option value="60_days">Closing in 60 Days</option>
              <option value="rolling">Rolling / Ongoing</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="f-apptype"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Application Method
            </label>
            <select
              id="f-apptype"
              value={filters.appType}
              onChange={(e) => setFilter("appType", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Submission Flows</option>
              <option value="internal_nayora">Direct Apply inside NAYORA</option>
              <option value="external_portal">Guided + External Portal</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="f-course"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Course / Field
            </label>
            <select
              id="f-course"
              value={filters.course}
              onChange={(e) => setFilter("course", e.target.value)}
              className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Courses & Streams</option>
              {COURSE_FILTER_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Status & Benefit row when expanded */}
        {showAdvancedFilters && (
          <div className="mt-3 grid gap-3 border-t border-[var(--ny-border)] pt-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="f-benefit"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
              >
                Support Format
              </label>
              <select
                id="f-benefit"
                value={filters.benefitType}
                onChange={(e) => setFilter("benefitType", e.target.value)}
                className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
              >
                <option value="all">All Benefit Types</option>
                {(
                  Object.entries(FINANCIAL_BENEFIT_LABELS) as Array<
                    [FinancialBenefitType, string]
                  >
                ).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="f-status"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
              >
                Lifecycle Status
              </label>
              <select
                id="f-status"
                value={filters.status}
                onChange={(e) => setFilter("status", e.target.value)}
                className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
              >
                <option value="all">All Statuses</option>
                {Object.entries(LIFECYCLE_STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Active Chips */}
        {activeChips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--ny-border)] pt-3">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
              <Filter className="h-3 w-3" />
              Active:
            </span>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() =>
                  setFilter(
                    chip.key,
                    (chip.key === "q" ? "" : "all") as DiscoveryFilterState[typeof chip.key]
                  )
                }
                className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ny-accent-text)]"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ny-text-muted)]">
        <p>
          Showing{" "}
          <strong className="text-[var(--ny-text)]">{filtered.length}</strong> of{" "}
          {initialItems.length} opportunities
        </p>
        <p>
          Select up to 3 listings with <strong>Compare</strong> to evaluate side
          by side.
        </p>
      </div>

      {/* Listing Grid */}
      {filtered.length === 0 ? (
        <div className="nayora-panel rounded-2xl p-10 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-[var(--ny-accent-text)]" />
          <h2 className="mt-3 font-display text-xl font-bold text-[var(--ny-text)]">
            No matching opportunities found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ny-text-muted)]">
            Try clearing a strict filter (such as skill or state restriction) or
            include Rolling and All India listings.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="nayora-btn-primary mt-5 rounded-xl px-5 py-2.5 text-sm"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map(
            ({ opportunity, evaluation, isSaved, applicationId }) => {
              const selectedForCompare = compareIds.includes(opportunity.id);
              return (
                <article
                  key={opportunity.id}
                  data-testid={`opp-card-${opportunity.slug}`}
                  className="nayora-panel nayora-panel-hover flex flex-col justify-between rounded-2xl p-6"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CategoryBadge category={opportunity.category} />
                        <DeadlineBadge
                          deadline={opportunity.deadline}
                          deadlineType={opportunity.deadlineType}
                        />
                        <DemoDataBadge status={opportunity.verificationStatus} />
                      </div>
                      <EligibilityBadge status={evaluation.status} compact />
                    </div>

                    <Link
                      href={`/opportunities/${opportunity.slug}`}
                      className="group mt-3.5 block"
                    >
                      <h2 className="font-display text-lg font-bold text-[var(--ny-text)] transition-colors group-hover:text-[var(--ny-accent-text)]">
                        {opportunity.title}
                      </h2>
                    </Link>

                    <p className="mt-1 text-xs font-medium text-[var(--ny-text-muted)]">
                      {opportunity.organization}
                    </p>

                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                      {opportunity.summary}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(opportunity.skillsRequired ?? []).slice(0, 3).map((sk) => (
                        <span
                          key={sk}
                          className="rounded-md border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-2 py-0.5 text-[11px] text-[var(--ny-text-muted)]"
                        >
                          {sk}
                        </span>
                      ))}
                      <ApplicationTypeBadge
                        applicationType={opportunity.applicationType}
                      />
                    </div>

                    {/* Key Criteria Highlights */}
                    <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3 text-xs">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <IndianRupee className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-gold-text)]" />
                        <span className="truncate font-semibold text-[var(--ny-text)]">
                          {opportunity.stipendOrAmountLabel}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5 min-w-0">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ny-accent-text)]" />
                        <span className="truncate text-[var(--ny-text-secondary)]">
                          {opportunity.locationLabel}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-start gap-1.5 text-[11px] text-[var(--ny-text-muted)]">
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="line-clamp-1">
                          {evaluation.summaryHeadline}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
                    <OpportunityActions
                      opportunityId={opportunity.id}
                      opportunitySlug={opportunity.slug}
                      initialSaved={isSaved}
                      initialApplicationId={applicationId}
                      compact
                    />

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleCompare(opportunity.id)}
                        aria-pressed={selectedForCompare}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          selectedForCompare
                            ? "border-[var(--ny-accent)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                            : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                        }`}
                      >
                        <Scale className="h-3 w-3" />
                        <span>{selectedForCompare ? "Comparing" : "Compare"}</span>
                      </button>
                      <Link
                        href={`/opportunities/${opportunity.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
                      >
                        <span>View Details</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            }
          )}
        </div>
      )}

      {/* Floating Compare Sticky Bar */}
      {compareIds.length >= 1 && (
        <div className="sticky bottom-4 z-30 mx-auto max-w-2xl rounded-2xl border border-[var(--ny-accent-border)] bg-[var(--ny-surface-solid)] px-5 py-3 shadow-[0_14px_34px_rgba(32,42,50,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <strong className="text-[var(--ny-text)]">
                {compareIds.length} / 3 Selected to Compare
              </strong>
              <p className="text-[var(--ny-text-muted)]">
                Inspect eligibility, funding, and deadlines side by side.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="nayora-btn-secondary rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                Clear
              </button>
              <Link
                href={`/compare?ids=${encodeURIComponent(compareIds.join(","))}`}
                className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs"
              >
                <Scale className="h-3.5 w-3.5" />
                <span>Compare Now</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

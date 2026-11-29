import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import { getOpportunityLifecycleStatus } from "@/lib/india-data";
import {
  getAllOpportunities,
  getProfileByUserId,
  listApplications,
  listSavedOpportunities,
} from "@/lib/repository";
import { pullCatalogFromTursoToLocalSqlite } from "@/lib/turso";

export async function GET(request: Request) {
  await pullCatalogFromTursoToLocalSqlite();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const category = (searchParams.get("category") || "all").trim();
  const educationLevel = (searchParams.get("educationLevel") || "all").trim();
  const course = (searchParams.get("course") || "all").trim();
  const state = (searchParams.get("state") || "all").trim();
  const locationMode = (searchParams.get("locationMode") || "all").trim();
  const benefitType = (searchParams.get("benefitType") || "all").trim();
  const deadline = (searchParams.get("deadline") || "all").trim();
  const lifecycle = (searchParams.get("status") || "all").trim();
  const eligibilityFilter = (searchParams.get("eligibility") || "all").trim();
  const paidFilter = (searchParams.get("paid") || "all").trim();
  const skillFilter = (searchParams.get("skill") || "all").trim().toLowerCase();
  const appTypeFilter = (searchParams.get("appType") || "all").trim();
  const sort = (searchParams.get("sort") || "best_match").trim();

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const savedIds = new Set(
    user ? listSavedOpportunities(user.id).map((s) => s.opportunityId) : []
  );
  const appByOppId = new Map(
    user
      ? listApplications(user.id).map((a) => [a.opportunityId, a.id])
      : []
  );

  const all = getAllOpportunities();
  const todayIso = new Date().toISOString().slice(0, 10);
  const now = new Date(todayIso + "T00:00:00Z").getTime();

  let items = all.map((opportunity) => ({
    opportunity,
    evaluation: evaluateEligibility(profile, opportunity),
    isSaved: savedIds.has(opportunity.id),
    applicationId: appByOppId.get(opportunity.id) ?? null,
  }));

  if (q) {
    items = items.filter(({ opportunity }) => {
      const haystack = [
        opportunity.title,
        opportunity.organization,
        opportunity.summary,
        opportunity.description,
        opportunity.whoCanApply,
        opportunity.locationLabel,
        opportunity.stipendOrAmountLabel,
        ...opportunity.eligibleRegions,
        ...opportunity.eligibleStates,
        ...opportunity.eligibleCourses,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  if (category && category !== "all") {
    items = items.filter(({ opportunity }) => opportunity.category === category);
  }

  if (educationLevel && educationLevel !== "all") {
    items = items.filter(({ opportunity }) => {
      const edRule = opportunity.rules.find(
        (r) => r.ruleKey === "education_level"
      );
      if (!edRule || !Array.isArray(edRule.expectedValues)) return true;
      return edRule.expectedValues.includes(educationLevel);
    });
  }

  if (course && course !== "all") {
    items = items.filter(
      ({ opportunity }) =>
        opportunity.eligibleCourses.includes("All Disciplines") ||
        opportunity.eligibleCourses.some(
          (c) => c.toLowerCase() === course.toLowerCase()
        )
    );
  }

  if (state && state !== "all") {
    items = items.filter(
      ({ opportunity }) =>
        opportunity.eligibleStates.includes("Pan-India") ||
        opportunity.eligibleStates.some(
          (s) => s.toLowerCase() === state.toLowerCase()
        )
    );
  }

  if (locationMode && locationMode !== "all") {
    items = items.filter(
      ({ opportunity }) => opportunity.locationMode === locationMode
    );
  }

  if (benefitType && benefitType !== "all") {
    items = items.filter(
      ({ opportunity }) => opportunity.financialBenefitType === benefitType
    );
  }

  if (deadline && deadline !== "all") {
    items = items.filter(({ opportunity }) => {
      if (deadline === "rolling") return opportunity.deadlineType === "rolling";
      if (opportunity.deadlineType === "rolling") return false;
      const diffDays =
        (new Date(opportunity.deadline + "T00:00:00Z").getTime() - now) /
        (1000 * 60 * 60 * 24);
      if (deadline === "14_days") return diffDays <= 14;
      if (deadline === "30_days") return diffDays <= 30;
      if (deadline === "60_days") return diffDays <= 60;
      return true;
    });
  }

  if (lifecycle && lifecycle !== "all") {
    items = items.filter(
      ({ opportunity }) =>
        getOpportunityLifecycleStatus(opportunity) === lifecycle
    );
  }

  if (eligibilityFilter && eligibilityFilter !== "all") {
    items = items.filter(
      ({ evaluation }) => evaluation.status === eligibilityFilter
    );
  }

  if (paidFilter === "paid") {
    items = items.filter(({ opportunity }) => Boolean(opportunity.isPaid));
  } else if (paidFilter === "free") {
    items = items.filter(({ opportunity }) => !opportunity.isPaid);
  }

  if (skillFilter && skillFilter !== "all") {
    items = items.filter(({ opportunity }) =>
      (opportunity.skillsRequired ?? []).some((s) =>
        s.toLowerCase().includes(skillFilter)
      )
    );
  }

  if (appTypeFilter === "internal_nayora" || appTypeFilter === "external_portal") {
    items = items.filter(
      ({ opportunity }) => opportunity.applicationType === appTypeFilter
    );
  }

  items.sort((a, b) => {
    if (sort === "recent") {
      return (b.opportunity.publishedAt || "").localeCompare(
        a.opportunity.publishedAt || ""
      );
    }
    if (sort === "deadline_soon") {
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
    if (sort === "title_asc") {
      return a.opportunity.title.localeCompare(b.opportunity.title);
    }
    const statusWeight = { eligible: 3, needs_more_info: 2, not_eligible: 1 };
    const diff =
      statusWeight[b.evaluation.status] - statusWeight[a.evaluation.status];
    if (diff !== 0) return diff;
    return b.evaluation.matchScore - a.evaluation.matchScore;
  });

  return NextResponse.json({
    items,
    totalCount: all.length,
    filteredCount: items.length,
    hasProfile: Boolean(profile),
  });
}

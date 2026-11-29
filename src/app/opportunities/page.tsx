import React, { Suspense } from "react";
import { Compass } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  getAllOpportunities,
  getProfileByUserId,
  listApplications,
  listSavedOpportunities,
  listSearchHistory,
} from "@/lib/repository";
import { OpportunityDiscoveryClient } from "@/components/OpportunityDiscoveryClient";
import { pullCatalogFromTursoToLocalSqlite } from "@/lib/turso";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await pullCatalogFromTursoToLocalSqlite();
  const params = await searchParams;
  const pick = (key: string, fallback: string) => {
    const val = params[key];
    return typeof val === "string" ? val : fallback;
  };

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const savedSet = new Set(
    user ? listSavedOpportunities(user.id).map((s) => s.opportunityId) : []
  );
  const appMap = new Map(
    user
      ? listApplications(user.id).map((a) => [a.opportunityId, a.id])
      : []
  );
  const searchHistory = user ? listSearchHistory(user.id, 6) : [];

  const items = getAllOpportunities().map((opportunity) => ({
    opportunity,
    evaluation: evaluateEligibility(profile, opportunity),
    isSaved: savedSet.has(opportunity.id),
    applicationId: appMap.get(opportunity.id) ?? null,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          Opportunity Discovery Portal
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Explore Scholarships, Internships, Schemes & More
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Filter cleanly by category (including Government Schemes and Mentorship
          Programmes), education pathway, Indian state, skills, stipend, and
          deterministic eligibility status.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="mt-8 nayora-panel rounded-2xl p-8 text-sm text-[var(--ny-text-muted)]">
            Loading opportunity filters...
          </div>
        }
      >
        <OpportunityDiscoveryClient
          key={[
            pick("q", ""),
            pick("category", "all"),
            pick("educationLevel", "all"),
            pick("deadline", "all"),
            pick("eligibility", "all"),
            pick("sort", "best_match"),
          ].join("|")}
          initialItems={items}
          hasProfile={Boolean(profile)}
          authenticated={Boolean(user)}
          initialSearchHistory={searchHistory}
          initialFilters={{
            q: pick("q", ""),
            category: pick("category", "all"),
            educationLevel: pick("educationLevel", "all"),
            course: pick("course", "all"),
            state: pick("state", "all"),
            locationMode: pick("locationMode", "all"),
            benefitType: pick("benefitType", "all"),
            deadline: pick("deadline", "all"),
            status: pick("status", "all"),
            eligibility: pick("eligibility", "all"),
            paid: pick("paid", "all"),
            skill: pick("skill", "all"),
            appType: pick("appType", "all"),
            sort: pick("sort", "best_match"),
          }}
        />
      </Suspense>
    </div>
  );
}

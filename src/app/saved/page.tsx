import React from "react";
import { redirect } from "next/navigation";
import { Bookmark } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  getProfileByUserId,
  listApplications,
  listSavedOpportunities,
} from "@/lib/repository";
import { SavedOpportunitiesClient } from "@/components/SavedOpportunitiesClient";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/auth?next=/saved");
  }

  const profile = getProfileByUserId(user.id);
  const saved = listSavedOpportunities(user.id);
  const apps = listApplications(user.id);
  const appByOppId = new Map(apps.map((a) => [a.opportunityId, a.id]));

  const items = saved.map((s) => ({
    ...s,
    evaluation: evaluateEligibility(profile, s.opportunity),
    applicationId: appByOppId.get(s.opportunityId) ?? null,
  }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-gold-text)]">
          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
          Saved Shortlist
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Saved Opportunities
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Keep your shortlisted scholarships, internships, and schemes in one
          place with private reminder notes before applying.
        </p>
      </div>

      <SavedOpportunitiesClient initialItems={items} authenticated={true} />
    </div>
  );
}

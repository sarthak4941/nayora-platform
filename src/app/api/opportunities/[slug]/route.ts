import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  getOpportunityBySlugOrId,
  getProfileByUserId,
  listApplications,
  listSavedOpportunities,
} from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const opportunity = getOpportunityBySlugOrId(slug);
  if (!opportunity) {
    return NextResponse.json(
      { error: "Opportunity not found." },
      { status: 404 }
    );
  }

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const evaluation = evaluateEligibility(profile, opportunity);

  const isSaved = user
    ? listSavedOpportunities(user.id).some(
        (s) => s.opportunityId === opportunity.id
      )
    : false;
  const application = user
    ? listApplications(user.id).find(
        (a) => a.opportunityId === opportunity.id
      ) ?? null
    : null;

  return NextResponse.json({
    opportunity,
    evaluation,
    isSaved,
    application,
    hasProfile: Boolean(profile),
  });
}

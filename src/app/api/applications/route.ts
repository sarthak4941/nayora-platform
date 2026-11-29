import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  createOrGetApplication,
  getProfileByUserId,
  listApplications,
} from "@/lib/repository";
import { pushUserWorkspaceToTurso } from "@/lib/turso";
import type { ApplicationPriority } from "@/types";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      {
        error: "Authentication required.",
        applications: [],
        authenticated: false,
      },
      { status: 401 }
    );
  }
  const profile = getProfileByUserId(user.id);
  const applications = listApplications(user.id).map((app) => ({
    ...app,
    evaluation: evaluateEligibility(profile, app.opportunity),
  }));
  return NextResponse.json({ applications, authenticated: true });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to start and track applications." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      opportunityId?: string;
      priority?: ApplicationPriority;
    };
    const opportunityId = (body.opportunityId || "").trim();
    if (!opportunityId) {
      return NextResponse.json(
        { error: "opportunityId is required." },
        { status: 400 }
      );
    }

    const priority: ApplicationPriority =
      body.priority === "high" || body.priority === "low"
        ? body.priority
        : "medium";
    const application = createOrGetApplication(
      user.id,
      opportunityId,
      priority
    );

    await pushUserWorkspaceToTurso(user.id);

    return NextResponse.json({ ok: true, application });
  } catch (err) {
    if (err instanceof Error && err.message === "OPPORTUNITY_NOT_FOUND") {
      return NextResponse.json(
        { error: "Opportunity not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Unable to create application." },
      { status: 500 }
    );
  }
}

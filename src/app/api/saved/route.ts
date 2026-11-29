import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  getProfileByUserId,
  listSavedOpportunities,
  saveOpportunityForUser,
  unsaveOpportunityForUser,
  updateSavedOpportunityNote,
} from "@/lib/repository";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", items: [], authenticated: false },
      { status: 401 }
    );
  }
  const profile = getProfileByUserId(user.id);
  const saved = listSavedOpportunities(user.id).map((item) => ({
    ...item,
    evaluation: evaluateEligibility(profile, item.opportunity),
  }));
  return NextResponse.json({ items: saved, authenticated: true });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to save opportunities." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      opportunityId?: string;
      notes?: string;
    };
    const opportunityId = (body.opportunityId || "").trim();
    if (!opportunityId) {
      return NextResponse.json(
        { error: "opportunityId is required." },
        { status: 400 }
      );
    }

    const item = saveOpportunityForUser(
      user.id,
      opportunityId,
      body.notes || ""
    );
    return NextResponse.json({ ok: true, item });
  } catch (err) {
    if (err instanceof Error && err.message === "OPPORTUNITY_NOT_FOUND") {
      return NextResponse.json(
        { error: "Opportunity not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Failed to save opportunity." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const body = (await request.json()) as {
    opportunityId?: string;
    notes?: string;
  };
  const opportunityId = (body.opportunityId || "").trim();
  if (!opportunityId) {
    return NextResponse.json(
      { error: "opportunityId is required." },
      { status: 400 }
    );
  }
  const ok = updateSavedOpportunityNote(
    user.id,
    opportunityId,
    String(body.notes ?? "")
  );
  if (!ok) {
    return NextResponse.json(
      { error: "Saved opportunity not found." },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  let opportunityId = searchParams.get("opportunityId") || "";
  if (!opportunityId) {
    try {
      const body = (await request.json()) as { opportunityId?: string };
      opportunityId = body.opportunityId || "";
    } catch {
      // ignore empty body
    }
  }
  if (!opportunityId) {
    return NextResponse.json(
      { error: "opportunityId is required." },
      { status: 400 }
    );
  }

  const removed = unsaveOpportunityForUser(user.id, opportunityId);
  return NextResponse.json({ ok: true, removed });
}

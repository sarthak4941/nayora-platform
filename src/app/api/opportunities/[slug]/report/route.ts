import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { submitOpportunityReport } from "@/lib/ingestion";
import { getOpportunityBySlugOrId } from "@/lib/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const opportunity = getOpportunityBySlugOrId(slug);
    if (!opportunity) {
      return NextResponse.json(
        { error: "Opportunity not found." },
        { status: 404 }
      );
    }

    const body = (await request.json()) as {
      reason?: string;
      details?: string;
    };
    const reason = (body.reason || "").trim();
    const details = (body.details || "").trim();

    if (!reason || details.length < 10) {
      return NextResponse.json(
        {
          error:
            "Please select a reason and describe the issue (minimum 10 characters).",
        },
        { status: 400 }
      );
    }

    const user = await getSessionUser();
    const report = submitOpportunityReport({
      opportunityId: opportunity.id,
      userId: user?.id ?? null,
      reason,
      details,
    });

    return NextResponse.json({
      ok: true,
      report,
      message:
        "Thank you. This opportunity has been flagged for source verification in the Admin queue.",
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to submit report." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  consumeCopilotRateLimit,
  getCopilotConfigurationStatus,
  MAX_COPILOT_HISTORY_TURNS,
  MAX_COPILOT_MESSAGE_LENGTH,
  runOpportunityCopilot,
  type CopilotActionType,
  type CopilotTurnInput,
} from "@/lib/copilot";
import {
  clearCopilotInteractions,
  evaluateAllOpportunitiesForProfile,
  getAllOpportunities,
  getOpportunityBySlugOrId,
  getProfileByUserId,
  listApplications,
  listCopilotInteractions,
  listSavedOpportunities,
  recordCopilotInteraction,
} from "@/lib/repository";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VALID_ACTIONS: CopilotActionType[] = [
  "explain_eligibility",
  "preparation_plan",
  "draft_response",
  "explain_terminology",
  "custom_question",
];

function getRateLimitClientKey(request: Request, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return `ip:${forwarded || realIp || "local"}`;
}

export async function GET() {
  const user = await getSessionUser();
  const status = getCopilotConfigurationStatus();
  console.info(
    `[NAYORA /api/copilot GET] configured=${status.configured} provider=${status.provider} model=${
      status.model || "none"
    }`
  );
  const history = user ? listCopilotInteractions(user.id, 15) : [];
  return NextResponse.json({
    status,
    history,
    authenticated: Boolean(user),
  });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (user) {
    clearCopilotInteractions(user.id);
  }
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  try {
    let body: {
      opportunityId?: string | null;
      actionType?: CopilotActionType;
      message?: string;
      history?: CopilotTurnInput[];
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json(
        { error: "Invalid request payload. Please send valid JSON." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const actionType: CopilotActionType = VALID_ACTIONS.includes(
      body.actionType as CopilotActionType
    )
      ? (body.actionType as CopilotActionType)
      : "custom_question";

    const rawMessage = typeof body.message === "string" ? body.message : "";
    const message = rawMessage.trim();
    if (actionType === "custom_question" && !message) {
      return NextResponse.json(
        { error: "Please enter a question for NAYORA Opportunity Copilot." },
        { status: 400 }
      );
    }
    if (message.length > MAX_COPILOT_MESSAGE_LENGTH) {
      return NextResponse.json(
        {
          error: `Your question exceeds the ${MAX_COPILOT_MESSAGE_LENGTH.toLocaleString()} character limit. Please shorten it and try again.`,
        },
        { status: 400 }
      );
    }

    const user = await getSessionUser();
    const rateLimit = consumeCopilotRateLimit(
      getRateLimitClientKey(request, user?.id)
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many Copilot requests. Please wait ${rateLimit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const sanitizedHistory: CopilotTurnInput[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (turn): turn is CopilotTurnInput =>
              Boolean(turn) &&
              typeof turn === "object" &&
              (turn.role === "user" || turn.role === "assistant") &&
              typeof turn.content === "string" &&
              turn.content.trim().length > 0
          )
          .slice(-MAX_COPILOT_HISTORY_TURNS)
          .map((turn) => ({
            role: turn.role,
            content: turn.content.trim().slice(0, 1500),
          }))
      : [];

    const profile = user ? getProfileByUserId(user.id) : null;
    const opportunity = body.opportunityId
      ? getOpportunityBySlugOrId(body.opportunityId)
      : null;

    if (body.opportunityId && !opportunity) {
      return NextResponse.json(
        { error: "Selected opportunity was not found." },
        { status: 404 }
      );
    }

    const evaluation = opportunity
      ? evaluateEligibility(profile, opportunity)
      : null;

    let studentSummary = undefined;
    if (user) {
      const evaluated = evaluateAllOpportunitiesForProfile(profile);
      const saved = listSavedOpportunities(user.id);
      const apps = listApplications(user.id);
      const activeWithDeadlines = apps
        .filter(
          (a) =>
            a.opportunity.deadlineType === "fixed" &&
            a.status !== "submitted" &&
            a.status !== "withdrawn"
        )
        .sort((a, b) =>
          a.opportunity.deadline.localeCompare(b.opportunity.deadline)
        );
      studentSummary = {
        savedCount: saved.length,
        activeApplicationCount: apps.length,
        eligibleCount: evaluated.filter(
          (e) => e.evaluation.status === "eligible"
        ).length,
        needsInfoCount: evaluated.filter(
          (e) => e.evaluation.status === "needs_more_info"
        ).length,
        nearestDeadline: activeWithDeadlines[0]
          ? {
              title: activeWithDeadlines[0].opportunity.title,
              deadline: activeWithDeadlines[0].opportunity.deadline,
            }
          : null,
      };
    }

    const catalogSummary = !opportunity
      ? getAllOpportunities().map((item) => ({
          slug: item.slug,
          title: item.title,
          organization: item.organization,
          category: item.category,
          benefit: item.stipendOrAmountLabel,
          deadline: item.deadline,
          deadlineType: item.deadlineType,
          verificationStatus: item.verificationStatus,
        }))
      : undefined;

    const result = await runOpportunityCopilot({
      actionType,
      message,
      history: sanitizedHistory,
      profile,
      opportunity,
      evaluation,
      studentSummary,
      catalogSummary,
      allowDemoFallback: false,
    });

    if (result.error) {
      console.error(
        `[NAYORA /api/copilot POST] error_status=${result.httpStatus ?? 502} mode=${
          result.mode
        }`
      );
      return NextResponse.json(
        {
          error: result.error,
          providerLabel: result.providerLabel,
          mode: result.mode,
        },
        { status: result.httpStatus ?? 502 }
      );
    }

    if (user) {
      recordCopilotInteraction(
        user.id,
        opportunity?.id ?? null,
        message || actionType,
        result.reply,
        result.mode,
        actionType
      );
    }

    return NextResponse.json({
      ok: true,
      ...result,
      evaluation,
    });
  } catch {
    return NextResponse.json(
      { error: "Copilot request failed. Please try again." },
      { status: 500 }
    );
  }
}

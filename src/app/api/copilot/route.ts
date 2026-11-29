import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  consumeCopilotRateLimit,
  getCopilotConfigurationStatus,
  MAX_COPILOT_HISTORY_TURNS,
  MAX_COPILOT_MESSAGE_LENGTH,
  runOpportunityCopilot,
  streamOpportunityCopilot,
  type CopilotActionType,
  type CopilotTurnInput,
} from "@/lib/copilot";
import {
  clearCopilotInteractions,
  evaluateAllOpportunitiesForProfile,
  getProfileByUserId,
  getOpportunityBySlugOrId,
  getUserPreferences,
  listApplications,
  listCopilotInteractions,
  listSavedOpportunities,
  listUserDocuments,
  recordCopilotInteraction,
} from "@/lib/repository";
import { matchDocumentsForOpportunity } from "@/lib/document-matcher";
import { listOpportunitySources } from "@/lib/ingestion";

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

function formatSseEvent(event: string, data: unknown): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return new TextEncoder().encode(payload);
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
    ok: true,
    available: status.configured,
    history,
    authenticated: Boolean(user),
  });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  clearCopilotInteractions(user.id);
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  try {
    let body: {
      opportunityId?: string | null;
      actionType?: CopilotActionType;
      message?: string;
      history?: CopilotTurnInput[];
      stream?: boolean;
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
        { error: "Please enter a question for NAYORA AI Copilot." },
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
          error: `Too many requests. Please wait ${rateLimit.retryAfterSeconds} seconds before trying again.`,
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

    const evaluatedCatalog = evaluateAllOpportunitiesForProfile(profile);
    const verdictByOppId = new Map(
      evaluatedCatalog.map((e) => [e.opportunity.id, e.evaluation.status])
    );

    const sourcesSummary = listOpportunitySources().map((s) => ({
      name: s.name,
      accessMode: s.accessMode,
      lastSyncedAt: s.lastSyncedAt,
    }));

    let studentSummary = undefined;
    if (user) {
      const saved = listSavedOpportunities(user.id);
      const apps = listApplications(user.id);
      const vaultDocs = listUserDocuments(user.id);
      const prefs = getUserPreferences(user.id);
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

      const missingDocsAcrossApps: Array<{
        title: string;
        missingDocs: string[];
      }> = [];
      for (const app of apps) {
        if (app.status === "submitted" || app.status === "withdrawn") continue;
        const matchReport = matchDocumentsForOpportunity(
          app.opportunity,
          vaultDocs
        );
        const need = matchReport.items
          .filter((item) => item.status !== "available")
          .map((item) => `${item.label} (${item.status})`);
        if (need.length > 0) {
          missingDocsAcrossApps.push({
            title: app.opportunity.title,
            missingDocs: need,
          });
        }
      }

      studentSummary = {
        savedCount: saved.length,
        activeApplicationCount: apps.length,
        eligibleCount: evaluatedCatalog.filter(
          (e) => e.evaluation.status === "eligible"
        ).length,
        needsInfoCount: evaluatedCatalog.filter(
          (e) => e.evaluation.status === "needs_more_info"
        ).length,
        nearestDeadline: activeWithDeadlines[0]
          ? {
              title: activeWithDeadlines[0].opportunity.title,
              deadline: activeWithDeadlines[0].opportunity.deadline,
            }
          : null,
        preferredLanguage: prefs.language,
        vaultDocumentsSummary: vaultDocs
          .filter((d) => !d.applicationId)
          .slice(0, 12)
          .map(
            (d) =>
              `${d.label} (${d.fileName}, status=${d.verificationStatus || "pending_confirmation"}${
                d.expiryDate ? `, expires=${d.expiryDate}` : ""
              })`
          ),
        missingDocsAcrossApps: missingDocsAcrossApps.slice(0, 6),
        activeApplicationsSummary: apps.slice(0, 8).map((a) => ({
          title: a.opportunity.title,
          status: a.status,
          referenceId: a.referenceId ?? null,
          deadline: a.opportunity.deadline,
        })),
        verifiedSourcesSummary: sourcesSummary,
      };
    }

    const catalogSummary = !opportunity
      ? evaluatedCatalog.map(({ opportunity: item, evaluation: ev }) => ({
          slug: item.slug,
          title: item.title,
          organization: item.organization,
          category: item.category,
          benefit: item.stipendOrAmountLabel,
          deadline: item.deadline,
          deadlineType: item.deadlineType,
          verificationStatus: item.verificationStatus,
          opportunityStatus: item.opportunityStatus,
          officialUrl: item.officialUrl,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          lastVerifiedAt: item.lastVerifiedAt,
          eligibilityVerdict: verdictByOppId.get(item.id) || ev.status,
        }))
      : undefined;

    if (body.stream) {
      const sseStream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let closed = false;
          const safeEnqueue = (data: Uint8Array) => {
            if (closed) return;
            try {
              controller.enqueue(data);
            } catch {
              closed = true;
            }
          };

          safeEnqueue(formatSseEvent("start", { ok: true }));

          const result = await streamOpportunityCopilot({
            actionType,
            message,
            history: sanitizedHistory,
            profile,
            opportunity,
            evaluation,
            studentSummary,
            catalogSummary,
            abortSignal: request.signal,
            onChunk: (delta) => {
              safeEnqueue(formatSseEvent("chunk", { delta }));
            },
          });

          if (result.error) {
            console.error(
              `[NAYORA /api/copilot STREAM] error_status=${result.httpStatus ?? 502}`
            );
            safeEnqueue(formatSseEvent("error", { error: result.error }));
          } else {
            if (user && result.reply && !result.aborted) {
              recordCopilotInteraction(
                user.id,
                opportunity?.id ?? null,
                message || actionType,
                result.reply,
                result.mode,
                actionType
              );
            }
            safeEnqueue(
              formatSseEvent("done", {
                ok: true,
                reply: result.reply,
                followUpPrompts: result.followUpPrompts,
                sources: result.sources,
                evaluation,
                aborted: Boolean(result.aborted),
              })
            );
          }

          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore stream already closed
            }
          }
        },
      });

      return new Response(sseStream, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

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
          providerLabel: "NAYORA AI Copilot",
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
      reply: result.reply,
      mode: result.mode,
      providerLabel: "NAYORA AI Copilot",
      isSimulated: result.isSimulated,
      followUpPrompts: result.followUpPrompts,
      sources: result.sources,
      evaluation,
    });
  } catch {
    return NextResponse.json(
      { error: "NAYORA AI Copilot request failed. Please try again." },
      { status: 500 }
    );
  }
}

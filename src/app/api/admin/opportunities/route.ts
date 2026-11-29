import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { getDbStorageInfo, getManagedDatabaseConfig } from "@/lib/db";
import {
  approveAndPublishCandidate,
  createAdminOpportunityDirect,
  createOpportunitySource,
  ingestCandidateRecord,
  listIngestionLogs,
  listOpportunityCandidates,
  listOpportunityReports,
  listOpportunitySources,
  refreshOpportunityLifecycles,
  rejectCandidate,
  resolveOpportunityReport,
  syncAllEnabledSources,
  syncSourceById,
  updateOpportunityAdmin,
  validatePublicHttpUrl,
  verifyOfficialSourceUrl,
} from "@/lib/ingestion";
import { getAllOpportunities } from "@/lib/repository";
import { getObjectStorageStatus } from "@/lib/storage";
import {
  pullCatalogFromTursoToLocalSqlite,
  pushCatalogAndLogsToTurso,
} from "@/lib/turso";
import type { LocationMode, Opportunity, OpportunityCategory } from "@/types";

export async function GET() {
  const admin = await requireAdminUser();
  if (!admin) {
    return NextResponse.json(
      { error: "Admin authorization required." },
      { status: 403 }
    );
  }

  await pullCatalogFromTursoToLocalSqlite(true);

  return NextResponse.json({
    ok: true,
    sources: listOpportunitySources(),
    candidates: listOpportunityCandidates(),
    logs: listIngestionLogs(30),
    reports: listOpportunityReports(),
    opportunities: getAllOpportunities(true),
    health: {
      storage: getDbStorageInfo(),
      objectStorage: getObjectStorageStatus(),
      managedConfig: getManagedDatabaseConfig(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
  });
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return NextResponse.json(
      { error: "Admin authorization required." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action || "");

    if (action === "verify_url") {
      const url = String(body.url || "").trim();
      const result = await verifyOfficialSourceUrl(url);
      return NextResponse.json({ ok: true, verification: result });
    }

    if (action === "add_source") {
      const name = String(body.name || "").trim();
      const baseUrl = String(body.baseUrl || "").trim();
      const feedUrl = String(body.feedUrl || baseUrl).trim();
      const providerType = String(body.providerType || "Official Portal").trim();
      const accessMode = (
        ["rss", "json_feed", "html_meta", "manual_review"].includes(
          String(body.accessMode)
        )
          ? String(body.accessMode)
          : "rss"
      ) as "rss" | "json_feed" | "html_meta" | "manual_review";

      if (!name || !validatePublicHttpUrl(baseUrl) || !validatePublicHttpUrl(feedUrl)) {
        return NextResponse.json(
          { error: "Valid source name and public HTTPS/HTTP URLs are required." },
          { status: 400 }
        );
      }
      const source = createOpportunitySource({
        name,
        providerType,
        baseUrl,
        feedUrl,
        accessMode,
      });
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true, source });
    }

    if (action === "sync_source") {
      const sourceId = String(body.sourceId || "");
      const log = await syncSourceById(sourceId, "manual_admin");
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true, log });
    }

    if (action === "sync_all") {
      const result = await syncAllEnabledSources("manual_admin");
      return NextResponse.json({ ok: true, ...result });
    }

    if (action === "refresh_lifecycles") {
      const result = refreshOpportunityLifecycles();
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true, ...result });
    }

    if (action === "import_candidate") {
      const title = String(body.title || "").trim();
      const organization = String(body.organization || "").trim();
      const officialUrl = String(body.officialUrl || "").trim();
      const sourceUrl = String(body.sourceUrl || officialUrl).trim();
      if (!title || !organization || !validatePublicHttpUrl(officialUrl)) {
        return NextResponse.json(
          {
            error:
              "Title, organization, and a valid public official URL are required.",
          },
          { status: 400 }
        );
      }

      const checkSource = body.verifyUrlNow !== false
        ? await verifyOfficialSourceUrl(officialUrl)
        : null;

      const imported = ingestCandidateRecord({
        sourceId: body.sourceId ? String(body.sourceId) : null,
        title,
        organization,
        category: body.category as OpportunityCategory,
        summary: String(body.summary || title),
        description: String(body.description || body.summary || title),
        whoCanApply: String(body.whoCanApply || ""),
        eligibilitySummary: String(body.eligibilitySummary || ""),
        stipendOrAmountLabel: String(body.stipendOrAmountLabel || ""),
        applicationStartDate: String(body.applicationStartDate || ""),
        deadline: String(body.deadline || "rolling"),
        deadlineType: body.deadlineType === "fixed" ? "fixed" : "rolling",
        locationMode: (body.locationMode as LocationMode) || "remote",
        locationLabel: String(body.locationLabel || "India (Pan-India)"),
        officialUrl,
        sourceUrl,
        requiredDocuments: Array.isArray(body.requiredDocuments)
          ? body.requiredDocuments.map(String)
          : String(body.requiredDocumentsText || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
        sourceHttpStatus: checkSource?.httpStatus ?? null,
        verificationStatus: checkSource?.reachable
          ? "source_verified"
          : "pending_review",
        reviewerNotes: checkSource?.note || "Admin-imported record awaiting review.",
      });

      await pushCatalogAndLogsToTurso();
      return NextResponse.json({
        ok: true,
        duplicate: imported.duplicate,
        candidate: imported.candidate,
        urlVerification: checkSource,
      });
    }

    if (action === "approve_candidate") {
      const candidateId = String(body.candidateId || "");
      const markVerified = body.markVerified !== false;
      const published = approveAndPublishCandidate({
        candidateId,
        reviewerUserId: admin.id,
        markVerified,
        reviewerNotes: body.reviewerNotes ? String(body.reviewerNotes) : undefined,
      });
      if (!published) {
        return NextResponse.json(
          { error: "Candidate not found." },
          { status: 404 }
        );
      }
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true, ...published });
    }

    if (action === "reject_candidate") {
      const candidateId = String(body.candidateId || "");
      const ok = rejectCandidate(
        candidateId,
        admin.id,
        String(body.reviewerNotes || "Rejected during admin review.")
      );
      if (!ok) {
        return NextResponse.json(
          { error: "Candidate not found." },
          { status: 404 }
        );
      }
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true });
    }

    if (action === "create_opportunity") {
      const title = String(body.title || "").trim();
      const organization = String(body.organization || "").trim();
      const officialUrl = String(body.officialUrl || "").trim();
      const sourceUrl = String(body.sourceUrl || officialUrl).trim();
      if (!title || !organization || !validatePublicHttpUrl(officialUrl)) {
        return NextResponse.json(
          {
            error:
              "Title, organization, and a valid public official URL are required.",
          },
          { status: 400 }
        );
      }
      const created = createAdminOpportunityDirect({
        title,
        organization,
        category: (body.category as OpportunityCategory) || "scholarship",
        summary: String(body.summary || title),
        description: String(body.description || body.summary || title),
        whoCanApply: String(body.whoCanApply || "Check official eligibility rules."),
        eligibilitySummary: String(
          body.eligibilitySummary || body.whoCanApply || ""
        ),
        stipendOrAmountLabel: String(
          body.stipendOrAmountLabel || "See official portal"
        ),
        applicationStartDate: String(body.applicationStartDate || ""),
        deadline: String(body.deadline || "rolling"),
        deadlineType: body.deadlineType === "fixed" ? "fixed" : "rolling",
        locationMode: (body.locationMode as LocationMode) || "remote",
        locationLabel: String(body.locationLabel || "India (Pan-India)"),
        officialUrl,
        sourceUrl,
        requiredDocuments: Array.isArray(body.requiredDocuments)
          ? body.requiredDocuments.map(String)
          : String(body.requiredDocumentsText || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
        verificationStatus:
          (body.verificationStatus as Opportunity["verificationStatus"]) ||
          "verified_source",
      });
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true, opportunity: created });
    }

    if (action === "update_opportunity") {
      const opportunityId = String(body.opportunityId || "");
      const ok = updateOpportunityAdmin(opportunityId, {
        title: body.title ? String(body.title) : undefined,
        organization: body.organization ? String(body.organization) : undefined,
        deadline: body.deadline ? String(body.deadline) : undefined,
        deadlineType:
          body.deadlineType === "fixed" || body.deadlineType === "rolling"
            ? body.deadlineType
            : undefined,
        officialUrl: body.officialUrl ? String(body.officialUrl) : undefined,
        sourceUrl: body.sourceUrl ? String(body.sourceUrl) : undefined,
        verificationStatus: body.verificationStatus as
          | Opportunity["verificationStatus"]
          | undefined,
        opportunityStatus: body.opportunityStatus as
          | Opportunity["opportunityStatus"]
          | undefined,
        isPublished:
          typeof body.isPublished === "boolean" ? body.isPublished : undefined,
      });
      if (!ok) {
        return NextResponse.json(
          { error: "Opportunity not found." },
          { status: 404 }
        );
      }
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true });
    }

    if (action === "resolve_report") {
      const reportId = String(body.reportId || "");
      const status = body.status === "dismissed" ? "dismissed" : "resolved";
      const ok = resolveOpportunityReport(
        reportId,
        status,
        String(body.resolutionNotes || "")
      );
      if (!ok) {
        return NextResponse.json({ error: "Report not found." }, { status: 404 });
      }
      await pushCatalogAndLogsToTurso();
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported admin action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Admin operation failed.",
      },
      { status: 500 }
    );
  }
}

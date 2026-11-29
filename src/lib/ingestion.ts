import crypto from "node:crypto";
import { getDb } from "./db.ts";
import { getOpportunityLifecycleStatus } from "./india-data.ts";
import { getTodayIsoDate, notifyMatchingStudentsForOpportunity } from "./notifications.ts";
import { pushCatalogAndLogsToTurso } from "./turso.ts";
import type {
  EligibilityRule,
  LocationMode,
  Opportunity,
  OpportunityCandidateRecord,
  OpportunityCategory,
  OpportunityIngestionLogRecord,
  OpportunityReportRecord,
  OpportunitySourceRecord,
} from "../types/index.ts";

const VALID_CATEGORIES = new Set<OpportunityCategory>([
  "scholarship",
  "internship",
  "fellowship",
  "competition",
  "government_scheme",
  "mentorship",
  "skill_development",
]);

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".local")
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|127\.)/.test(lower)) return true;
  const match172 = lower.match(/^172\.(\d{1,2})\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validatePublicHttpUrl(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (isPrivateOrLocalHostname(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function computeCandidateExternalKey(
  title: string,
  officialUrl: string
): string {
  const normalized = `${title.trim().toLowerCase()}|${officialUrl
    .trim()
    .toLowerCase()}`;
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "opportunity"}-${crypto.randomUUID().slice(0, 6)}`;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ParsedFeedItem {
  title: string;
  url: string;
  summary: string;
  publishedAt: string;
}

export function isStudentOpportunityRelevantText(
  title: string,
  summary: string
): boolean {
  const combined = `${title} ${summary}`;
  return /\b(scholarship|scholarships|fellowship|fellowships|internship|internships|apprenticeship|apprentice|stipend|students?|youth|skill\s+india|pmkvy|aicte|ugc|grant|grants|hackathon|mentorship|polytechnic|iti|olympiad|financial\s+aid|tuition)\b/i.test(
    combined
  );
}

/**
 * Verifies live published non-example opportunity official URLs safely (respecting logins & CAPTCHAs),
 * refreshing `last_verified_at` when reachable and flagging broken 404/410 links for admin review.
 */
export async function verifyPublishedOpportunityUrls(
  maxUrls = 6
): Promise<{ checkedCount: number; verifiedCount: number; flaggedCount: number }> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, official_url, verification_status, opportunity_status
       FROM opportunities
       WHERE is_published = 1
         AND LOWER(official_url) NOT LIKE '%.example%'
       ORDER BY last_verified_at ASC
       LIMIT ?`
    )
    .all(maxUrls);

  let checkedCount = 0;
  let verifiedCount = 0;
  let flaggedCount = 0;
  const today = getTodayIsoDate();

  for (const row of rows) {
    const url = String(row.official_url || "").trim();
    if (!validatePublicHttpUrl(url)) continue;
    checkedCount++;
    const check = await verifyOfficialSourceUrl(url);
    if (check.reachable) {
      verifiedCount++;
      db.prepare(`UPDATE opportunities SET last_verified_at = ? WHERE id = ?`).run(
        today,
        String(row.id)
      );
    } else if (check.httpStatus === 404 || check.httpStatus === 410) {
      flaggedCount++;
      db.prepare(
        `UPDATE opportunities SET opportunity_status = 'needs_verification' WHERE id = ?`
      ).run(String(row.id));
    }
  }

  return { checkedCount, verifiedCount, flaggedCount };
}

export function parseRssOrAtomFeed(xml: string): ParsedFeedItem[] {
  const items: ParsedFeedItem[] = [];
  const itemMatches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];

  for (const block of itemMatches.slice(0, 30)) {
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefMatch = block.match(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i
    );
    const linkBodyMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(
      /<(?:description|summary|content)\b[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i
    );
    const dateMatch = block.match(
      /<(?:pubDate|updated|published)\b[^>]*>([\s\S]*?)<\/(?:pubDate|updated|published)>/i
    );

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
    const rawLink = linkHrefMatch
      ? linkHrefMatch[1].trim()
      : linkBodyMatch
        ? decodeXmlEntities(linkBodyMatch[1])
        : "";
    const summary = descMatch ? decodeXmlEntities(descMatch[1]) : title;
    const publishedAt = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";

    if (title.length >= 4 && validatePublicHttpUrl(rawLink)) {
      items.push({
        title: title.slice(0, 180),
        url: rawLink,
        summary: (summary || title).slice(0, 600),
        publishedAt,
      });
    }
  }

  return items;
}

export interface SourceUrlVerificationResult {
  url: string;
  reachable: boolean;
  httpStatus: number | null;
  requiresPortalOrBlocked: boolean;
  pageTitle: string;
  metaDescription: string;
  verifiedAt: string;
  note: string;
}

/**
 * Verifies an official opportunity/source URL safely without bypassing CAPTCHA,
 * login gates, or anti-bot protections.
 */
export async function verifyOfficialSourceUrl(
  rawUrl: string
): Promise<SourceUrlVerificationResult> {
  const now = new Date().toISOString();
  const parsed = validatePublicHttpUrl(rawUrl);
  if (!parsed) {
    return {
      url: rawUrl,
      reachable: false,
      httpStatus: null,
      requiresPortalOrBlocked: false,
      pageTitle: "",
      metaDescription: "",
      verifiedAt: now,
      note: "URL is invalid or points to a restricted local/private address.",
    };
  }

  try {
    const res = await fetch(parsed.toString(), {
      method: "GET",
      headers: {
        "User-Agent": "NAYORA-OpportunityVerifier/1.0 (+https://nayora-platform.vercel.app)",
        Accept: "text/html,application/json,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
    });

    const contentType = res.headers.get("content-type") || "";
    let pageTitle = "";
    let metaDescription = "";
    let hasCaptcha = false;

    if (contentType.includes("text/html")) {
      const html = (await res.text()).slice(0, 40000);
      const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (t) pageTitle = decodeXmlEntities(t[1]).slice(0, 160);
      const m = html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{4,300})["']/i
      );
      if (m) metaDescription = decodeXmlEntities(m[1]);
      hasCaptcha = /captcha|cf-turnstile|verify you are human|access denied/i.test(
        html
      );
    }

    const blocked =
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      hasCaptcha;

    return {
      url: res.url || parsed.toString(),
      reachable: res.ok && !blocked,
      httpStatus: res.status,
      requiresPortalOrBlocked: blocked,
      pageTitle,
      metaDescription,
      verifiedAt: now,
      note: blocked
        ? `Source responded with HTTP ${res.status}${hasCaptcha ? " / anti-bot check" : ""}. Manual admin verification required — no anti-bot bypass attempted.`
        : res.ok
          ? `Official URL verified reachable (HTTP ${res.status}).`
          : `Official URL returned HTTP ${res.status}. Needs verification before publishing.`,
    };
  } catch (err) {
    return {
      url: parsed.toString(),
      reachable: false,
      httpStatus: null,
      requiresPortalOrBlocked: false,
      pageTitle: "",
      metaDescription: "",
      verifiedAt: now,
      note:
        err instanceof Error
          ? `Verification fetch failed: ${err.message.slice(0, 120)}`
          : "Network error verifying official source URL.",
    };
  }
}

export function mapSourceRow(row: Record<string, unknown>): OpportunitySourceRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    providerType: String(row.provider_type),
    baseUrl: String(row.base_url),
    feedUrl: String(row.feed_url ?? ""),
    accessMode: (row.access_mode as OpportunitySourceRecord["accessMode"]) || "manual_review",
    enabled: Number(row.enabled) === 1,
    syncIntervalHours: Number(row.sync_interval_hours ?? 12),
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    lastStatus: String(row.last_status ?? "ready"),
    lastError: String(row.last_error ?? ""),
    createdAt: String(row.created_at),
  };
}

export function mapCandidateRow(
  row: Record<string, unknown>
): OpportunityCandidateRecord {
  const parseArr = (raw: unknown): string[] => {
    try {
      const p = JSON.parse(String(raw ?? "[]"));
      return Array.isArray(p) ? p.map(String) : [];
    } catch {
      return [];
    }
  };
  return {
    id: String(row.id),
    sourceId: row.source_id ? String(row.source_id) : null,
    externalKey: String(row.external_key),
    title: String(row.title),
    organization: String(row.organization),
    category: (VALID_CATEGORIES.has(row.category as OpportunityCategory)
      ? row.category
      : "scholarship") as OpportunityCategory,
    summary: String(row.summary),
    description: String(row.description),
    whoCanApply: String(row.who_can_apply ?? ""),
    eligibilitySummary: String(row.eligibility_summary),
    benefits: parseArr(row.benefits_json),
    stipendOrAmountLabel: String(row.stipend_or_amount_label ?? ""),
    applicationStartDate: String(row.application_start_date ?? ""),
    deadline: String(row.deadline ?? "rolling"),
    deadlineType: row.deadline_type === "fixed" ? "fixed" : "rolling",
    locationMode: (row.location_mode as LocationMode) || "remote",
    locationLabel: String(row.location_label ?? "India (Pan-India)"),
    officialUrl: String(row.official_url),
    sourceUrl: String(row.source_url),
    requiredDocuments: parseArr(row.required_documents_json),
    verificationStatus:
      (row.verification_status as OpportunityCandidateRecord["verificationStatus"]) ||
      "pending_review",
    sourceHttpStatus:
      row.source_http_status != null ? Number(row.source_http_status) : null,
    reviewerNotes: String(row.reviewer_notes ?? ""),
    publishedOpportunityId: row.published_opportunity_id
      ? String(row.published_opportunity_id)
      : null,
    discoveredAt: String(row.discovered_at),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
  };
}

export function listOpportunitySources(): OpportunitySourceRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM opportunity_sources ORDER BY created_at ASC`)
    .all()
    .map(mapSourceRow);
}

export function listOpportunityCandidates(
  status?: string
): OpportunityCandidateRecord[] {
  const db = getDb();
  const rows = status
    ? db
        .prepare(
          `SELECT * FROM opportunity_candidates WHERE verification_status = ? ORDER BY discovered_at DESC`
        )
        .all(status)
    : db
        .prepare(
          `SELECT * FROM opportunity_candidates ORDER BY discovered_at DESC LIMIT 60`
        )
        .all();
  return rows.map(mapCandidateRow);
}

export function listIngestionLogs(limit = 25): OpportunityIngestionLogRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT l.*, s.name AS source_name
       FROM opportunity_ingestion_logs l
       LEFT JOIN opportunity_sources s ON s.id = l.source_id
       ORDER BY l.finished_at DESC, l.rowid DESC
       LIMIT ?`
    )
    .all(limit);

  return rows.map((r) => ({
    id: String(r.id),
    sourceId: r.source_id ? String(r.source_id) : null,
    sourceName: r.source_name ? String(r.source_name) : "Catalog Refresh",
    triggerType:
      (r.trigger_type as OpportunityIngestionLogRecord["triggerType"]) || "cron",
    startedAt: String(r.started_at),
    finishedAt: String(r.finished_at),
    status: (r.status as OpportunityIngestionLogRecord["status"]) || "success",
    discoveredCount: Number(r.discovered_count ?? 0),
    newCandidatesCount: Number(r.new_candidates_count ?? 0),
    updatedCount: Number(r.updated_count ?? 0),
    duplicateCount: Number(r.duplicate_count ?? 0),
    expiredCount: Number(r.expired_count ?? 0),
    errorMessage: String(r.error_message ?? ""),
  }));
}

function getIngestionLogById(logId: string): OpportunityIngestionLogRecord {
  const db = getDb();
  const r = db
    .prepare(
      `SELECT l.*, s.name AS source_name
       FROM opportunity_ingestion_logs l
       LEFT JOIN opportunity_sources s ON s.id = l.source_id
       WHERE l.id = ?`
    )
    .get(logId);
  if (!r) {
    return listIngestionLogs(1)[0];
  }
  return {
    id: String(r.id),
    sourceId: r.source_id ? String(r.source_id) : null,
    sourceName: r.source_name ? String(r.source_name) : "Catalog Refresh",
    triggerType:
      (r.trigger_type as OpportunityIngestionLogRecord["triggerType"]) || "cron",
    startedAt: String(r.started_at),
    finishedAt: String(r.finished_at),
    status: (r.status as OpportunityIngestionLogRecord["status"]) || "success",
    discoveredCount: Number(r.discovered_count ?? 0),
    newCandidatesCount: Number(r.new_candidates_count ?? 0),
    updatedCount: Number(r.updated_count ?? 0),
    duplicateCount: Number(r.duplicate_count ?? 0),
    expiredCount: Number(r.expired_count ?? 0),
    errorMessage: String(r.error_message ?? ""),
  };
}

export function createOpportunitySource(input: {
  name: string;
  providerType: string;
  baseUrl: string;
  feedUrl: string;
  accessMode: OpportunitySourceRecord["accessMode"];
}): OpportunitySourceRecord {
  const db = getDb();
  const id = `src-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO opportunity_sources (
      id, name, provider_type, base_url, feed_url, access_mode,
      enabled, sync_interval_hours, last_status, last_error, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 12, 'ready', '', ?)`
  ).run(
    id,
    input.name.trim(),
    input.providerType.trim() || "Official Portal",
    input.baseUrl.trim(),
    input.feedUrl.trim() || input.baseUrl.trim(),
    input.accessMode,
    now
  );
  const row = db
    .prepare(`SELECT * FROM opportunity_sources WHERE id = ?`)
    .get(id);
  return mapSourceRow(row!);
}

/**
 * Refreshes lifecycle status across all opportunities (marking past-deadline listings closed/expired
 * and flagging stale/reported opportunities for verification).
 */
export function refreshOpportunityLifecycles(
  referenceDateIso = getTodayIsoDate()
): { updatedCount: number; expiredCount: number } {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, deadline, deadline_type, application_start_date, verification_status, opportunity_status
       FROM opportunities`
    )
    .all();

  const openReportOppIds = new Set(
    db
      .prepare(`SELECT DISTINCT opportunity_id FROM opportunity_reports WHERE status = 'open'`)
      .all()
      .map((r) => String(r.opportunity_id))
  );

  let updatedCount = 0;
  let expiredCount = 0;

  for (const row of rows) {
    const id = String(row.id);
    const startDate = String(row.application_start_date || "");
    const deadline = String(row.deadline || "rolling");
    const deadlineType = row.deadline_type === "fixed" ? "fixed" : "rolling";

    let nextStatus: Opportunity["opportunityStatus"] = "open";
    if (openReportOppIds.has(id)) {
      nextStatus = "needs_verification";
    } else if (
      deadlineType === "fixed" &&
      startDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
      referenceDateIso < startDate
    ) {
      nextStatus = "upcoming";
    } else {
      const lifecycle = getOpportunityLifecycleStatus(
        { deadline, deadlineType },
        referenceDateIso
      );
      if (lifecycle === "expired") {
        nextStatus = "closed";
        expiredCount++;
      } else if (lifecycle === "closing_soon") {
        nextStatus = "closing_soon";
      } else {
        nextStatus = "open";
      }
    }

    const currentStatus = String(row.opportunity_status || "open");
    const nextVerification =
      nextStatus === "closed" &&
      String(row.verification_status) !== "demonstration_record"
        ? "expired"
        : String(row.verification_status);

    if (
      nextStatus !== currentStatus ||
      nextVerification !== String(row.verification_status)
    ) {
      db.prepare(
        `UPDATE opportunities SET opportunity_status = ?, verification_status = ? WHERE id = ?`
      ).run(nextStatus, nextVerification, id);
      updatedCount++;
    }
  }

  return { updatedCount, expiredCount };
}

/**
 * Adds a newly discovered or admin-imported opportunity into the staging candidates table.
 * Detects duplicates against existing published opportunities and existing candidates.
 */
export function ingestCandidateRecord(input: {
  sourceId: string | null;
  title: string;
  organization: string;
  category?: OpportunityCategory;
  summary: string;
  description?: string;
  whoCanApply?: string;
  eligibilitySummary?: string;
  benefits?: string[];
  stipendOrAmountLabel?: string;
  applicationStartDate?: string;
  deadline?: string;
  deadlineType?: "fixed" | "rolling";
  locationMode?: LocationMode;
  locationLabel?: string;
  officialUrl: string;
  sourceUrl?: string;
  requiredDocuments?: string[];
  sourceHttpStatus?: number | null;
  verificationStatus?: OpportunityCandidateRecord["verificationStatus"];
  reviewerNotes?: string;
}): { candidate: OpportunityCandidateRecord | null; duplicate: boolean } {
  const db = getDb();
  const title = input.title.trim();
  const officialUrl = input.officialUrl.trim();
  const externalKey = computeCandidateExternalKey(title, officialUrl);

  const existingPublished = db
    .prepare(
      `SELECT id FROM opportunities WHERE source_hash = ? OR LOWER(official_url) = LOWER(?)`
    )
    .get(externalKey, officialUrl);
  if (existingPublished) {
    db.prepare(
      `UPDATE opportunities SET last_verified_at = ? WHERE id = ?`
    ).run(getTodayIsoDate(), String(existingPublished.id));
    return { candidate: null, duplicate: true };
  }

  const existingCandidate = db
    .prepare(
      `SELECT * FROM opportunity_candidates WHERE external_key = ? OR LOWER(official_url) = LOWER(?)`
    )
    .get(externalKey, officialUrl);
  if (existingCandidate) {
    return { candidate: mapCandidateRow(existingCandidate), duplicate: true };
  }

  const id = `cand-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const category: OpportunityCategory =
    input.category && VALID_CATEGORIES.has(input.category)
      ? input.category
      : "scholarship";
  const deadline = input.deadline?.trim() || "rolling";
  const deadlineType =
    input.deadlineType || (deadline === "rolling" ? "rolling" : "fixed");

  db.prepare(
    `INSERT INTO opportunity_candidates (
      id, source_id, external_key, title, organization, category, summary, description,
      who_can_apply, eligibility_summary, benefits_json, stipend_or_amount_label,
      application_start_date, deadline, deadline_type, location_mode, location_label,
      official_url, source_url, required_documents_json, raw_payload_json,
      verification_status, source_http_status, reviewer_notes, discovered_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.sourceId,
    externalKey,
    title,
    input.organization.trim() || "Official Provider",
    category,
    input.summary.trim() || title,
    input.description?.trim() || input.summary.trim() || title,
    input.whoCanApply?.trim() || "Check official eligibility rules on source portal.",
    input.eligibilitySummary?.trim() ||
      input.whoCanApply?.trim() ||
      "Verify official criteria on source page before applying.",
    JSON.stringify(input.benefits ?? []),
    input.stipendOrAmountLabel?.trim() || "See official portal",
    input.applicationStartDate?.trim() || getTodayIsoDate(),
    deadline,
    deadlineType,
    input.locationMode || "remote",
    input.locationLabel?.trim() || "India (Pan-India)",
    officialUrl,
    input.sourceUrl?.trim() || officialUrl,
    JSON.stringify(
      input.requiredDocuments && input.requiredDocuments.length > 0
        ? input.requiredDocuments
        : ["Academic Marksheet / Transcript", "Student ID / Bonafide Certificate"]
    ),
    JSON.stringify(input),
    input.verificationStatus || "pending_review",
    input.sourceHttpStatus ?? null,
    input.reviewerNotes || "",
    now
  );

  const row = db
    .prepare(`SELECT * FROM opportunity_candidates WHERE id = ?`)
    .get(id);
  return { candidate: mapCandidateRow(row!), duplicate: false };
}

export async function syncSourceById(
  sourceId: string,
  triggerType: OpportunityIngestionLogRecord["triggerType"] = "manual_admin"
): Promise<OpportunityIngestionLogRecord> {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM opportunity_sources WHERE id = ?`)
    .get(sourceId);
  if (!row) {
    throw new Error("SOURCE_NOT_FOUND");
  }
  const source = mapSourceRow(row);
  const startedAt = new Date().toISOString();
  const logId = `ing-${crypto.randomUUID().slice(0, 10)}`;

  if (source.accessMode === "manual_review") {
    const finishedAt = new Date().toISOString();
    const msg =
      source.lastError ||
      "Portal requires authenticated session or CAPTCHA and provides no public RSS/JSON API. Use Admin-assisted import + URL check.";
    db.prepare(
      `UPDATE opportunity_sources SET last_synced_at = ?, last_status = 'manual_review_required' WHERE id = ?`
    ).run(finishedAt, source.id);
    db.prepare(
      `INSERT INTO opportunity_ingestion_logs (
        id, source_id, trigger_type, started_at, finished_at, status,
        discovered_count, new_candidates_count, updated_count, duplicate_count, expired_count, error_message
      ) VALUES (?, ?, ?, ?, ?, 'skipped_manual_source', 0, 0, 0, 0, 0, ?)`
    ).run(logId, source.id, triggerType, startedAt, finishedAt, msg);
    return getIngestionLogById(logId);
  }

  let discoveredCount = 0;
  let newCandidatesCount = 0;
  let duplicateCount = 0;
  let status: OpportunityIngestionLogRecord["status"] = "success";
  let errorMessage = "";

  try {
    const parsedUrl = validatePublicHttpUrl(source.feedUrl || source.baseUrl);
    if (!parsedUrl) {
      throw new Error("Source URL is invalid or disallowed.");
    }

    const res = await fetch(parsedUrl.toString(), {
      method: "GET",
      headers: {
        "User-Agent": "NAYORA-PathBridge-Ingest/1.0",
        Accept:
          "application/rss+xml, application/atom+xml, application/json, text/xml, text/html",
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      status = "failed";
      errorMessage = `Source returned HTTP ${res.status}.`;
    } else if (source.accessMode === "json_feed") {
      const data = (await res.json()) as {
        items?: Array<Record<string, unknown>>;
      } | Array<Record<string, unknown>>;
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.items)
          ? data.items
          : [];
      for (const item of list.slice(0, 30)) {
        const title = String(item.title || "").trim();
        const url = String(item.officialUrl || item.url || "").trim();
        if (!title || !validatePublicHttpUrl(url)) continue;
        discoveredCount++;
        const resIngest = ingestCandidateRecord({
          sourceId: source.id,
          title,
          organization: String(item.organization || source.name),
          category: VALID_CATEGORIES.has(item.category as OpportunityCategory)
            ? (item.category as OpportunityCategory)
            : "scholarship",
          summary: String(item.summary || item.description || title),
          officialUrl: url,
          sourceUrl: source.feedUrl || source.baseUrl,
          deadline: item.deadline ? String(item.deadline) : "rolling",
          stipendOrAmountLabel: item.stipendOrAmountLabel
            ? String(item.stipendOrAmountLabel)
            : undefined,
          sourceHttpStatus: res.status,
          verificationStatus: "source_verified",
          reviewerNotes: `Discovered from verified JSON feed (${source.name}).`,
        });
        if (resIngest.duplicate) duplicateCount++;
        else newCandidatesCount++;
      }
    } else if (source.accessMode === "rss") {
      const xml = await res.text();
      const feedItems = parseRssOrAtomFeed(xml);
      const isBroadGovtFeed = /pib\.gov\.in/i.test(source.feedUrl || source.baseUrl);
      const filteredOutCount = isBroadGovtFeed
        ? feedItems.filter((fi) => !isStudentOpportunityRelevantText(fi.title, fi.summary)).length
        : 0;
      const relevantItems = isBroadGovtFeed
        ? feedItems.filter((fi) => isStudentOpportunityRelevantText(fi.title, fi.summary))
        : feedItems;

      for (const fi of relevantItems) {
        discoveredCount++;
        const resIngest = ingestCandidateRecord({
          sourceId: source.id,
          title: fi.title,
          organization: source.name,
          summary: fi.summary,
          officialUrl: fi.url,
          sourceUrl: source.feedUrl || source.baseUrl,
          sourceHttpStatus: res.status,
          verificationStatus: "pending_review",
          reviewerNotes: `Discovered via official RSS/Atom feed (${source.name}). Review deadline & eligibility before publishing.`,
        });
        if (resIngest.duplicate) duplicateCount++;
        else newCandidatesCount++;
      }
      if (isBroadGovtFeed) {
        errorMessage = `Scanned ${feedItems.length} official feed item(s); kept ${relevantItems.length} student-relevant item(s) (filtered ${filteredOutCount} general news notices).`;
      }
    } else {
      // html_meta health check: confirm official portal reachability in a single HTTP request
      const html = (await res.text()).slice(0, 40000);
      const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const pageTitle = t ? decodeXmlEntities(t[1]).slice(0, 140) : source.name;
      const hasCaptcha = /captcha|cf-turnstile|verify you are human|access denied/i.test(
        html
      );
      if (hasCaptcha || res.status === 401 || res.status === 403 || res.status === 429) {
        status = "partial";
        errorMessage = `Portal responded HTTP ${res.status}${hasCaptcha ? " / anti-bot protection" : ""}. Admin manual verification required.`;
      } else {
        errorMessage = `Verified portal reachable (HTTP ${res.status}). Page title: ${pageTitle || source.name}. Add specific announcements via Admin Import.`;
      }
    }
  } catch (err) {
    status = "failed";
    errorMessage =
      err instanceof Error ? err.message.slice(0, 180) : "Ingestion failed";
  }

  const finishedAt = new Date().toISOString();
  const { updatedCount, expiredCount } = refreshOpportunityLifecycles();

  db.prepare(
    `UPDATE opportunity_sources SET last_synced_at = ?, last_status = ?, last_error = ? WHERE id = ?`
  ).run(finishedAt, status, errorMessage, source.id);

  db.prepare(
    `INSERT INTO opportunity_ingestion_logs (
      id, source_id, trigger_type, started_at, finished_at, status,
      discovered_count, new_candidates_count, updated_count, duplicate_count, expired_count, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    logId,
    source.id,
    triggerType,
    startedAt,
    finishedAt,
    status,
    discoveredCount,
    newCandidatesCount,
    updatedCount,
    duplicateCount,
    expiredCount,
    errorMessage
  );

  return getIngestionLogById(logId);
}

export async function syncAllEnabledSources(
  triggerType: OpportunityIngestionLogRecord["triggerType"] = "cron"
): Promise<{
  logs: OpportunityIngestionLogRecord[];
  lifecycleRefresh: { updatedCount: number; expiredCount: number };
  urlVerification: { checkedCount: number; verifiedCount: number; flaggedCount: number };
  durablePersistence: { configured: boolean; persisted: boolean; error?: string };
}> {
  const sources = listOpportunitySources().filter((s) => s.enabled);
  const [logs, urlVerification] = await Promise.all([
    Promise.all(sources.map((s) => syncSourceById(s.id, triggerType))),
    verifyPublishedOpportunityUrls(6),
  ]);
  const lifecycleRefresh = refreshOpportunityLifecycles();
  const durablePersistence = await pushCatalogAndLogsToTurso();
  return { logs, lifecycleRefresh, urlVerification, durablePersistence };
}

/**
 * Publishes an approved candidate into the live opportunities table, sets verification status,
 * creates baseline deterministic eligibility rules, and notifies matching students.
 */
export function approveAndPublishCandidate(params: {
  candidateId: string;
  reviewerUserId: string;
  markVerified: boolean;
  reviewerNotes?: string;
}): {
  opportunityId: string;
  slug: string;
  notifiedStudents: number;
} | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM opportunity_candidates WHERE id = ?`)
    .get(params.candidateId);
  if (!row) return null;

  const cand = mapCandidateRow(row);
  const now = new Date().toISOString();
  const today = getTodayIsoDate();
  const oppId = cand.publishedOpportunityId || `opp-live-${crypto.randomUUID().slice(0, 8)}`;
  const slug = slugifyTitle(cand.title);
  const verificationStatus: Opportunity["verificationStatus"] = params.markVerified
    ? "verified_source"
    : "unverified";
  const sourceHash = computeCandidateExternalKey(cand.title, cand.officialUrl);

  const oppStatus = getOpportunityLifecycleStatus(
    { deadline: cand.deadline, deadlineType: cand.deadlineType },
    today
  );

  db.prepare(
    `INSERT INTO opportunities (
      id, slug, title, organization, category, summary, description,
      who_can_apply, eligibility_summary, education_requirement_text,
      academic_criteria_text, age_criteria_text, income_criteria_text,
      location_restrictions_text, benefits_json, financial_benefit_type,
      stipend_or_amount_label, application_start_date, deadline, deadline_type,
      location_mode, location_label, eligible_regions_json, eligible_states_json,
      eligible_courses_json, application_process_json, official_url,
      source_name, source_url, source_type, source_id, source_hash,
      opportunity_status, is_published, admin_locked,
      verification_status, last_verified_at, required_documents_json,
      terminology_glossary_json, featured, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin_import', ?, ?, ?, 1, 1, ?, ?, ?, ?, 0, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      organization = excluded.organization,
      category = excluded.category,
      summary = excluded.summary,
      description = excluded.description,
      who_can_apply = excluded.who_can_apply,
      eligibility_summary = excluded.eligibility_summary,
      deadline = excluded.deadline,
      deadline_type = excluded.deadline_type,
      official_url = excluded.official_url,
      source_url = excluded.source_url,
      verification_status = excluded.verification_status,
      last_verified_at = excluded.last_verified_at,
      required_documents_json = excluded.required_documents_json`
  ).run(
    oppId,
    slug,
    cand.title,
    cand.organization,
    cand.category,
    cand.summary,
    cand.description,
    cand.whoCanApply,
    cand.eligibilitySummary,
    "Check official student category & level",
    "Verified per official source announcement",
    "Check official portal age terms",
    "Check official portal income terms",
    cand.locationLabel,
    JSON.stringify(
      cand.benefits.length > 0
        ? cand.benefits
        : [cand.stipendOrAmountLabel || "Verified official benefit"]
    ),
    cand.category === "internship" ? "monthly_stipend" : "tuition_grant",
    cand.stipendOrAmountLabel || "See official announcement",
    cand.applicationStartDate || today,
    cand.deadline,
    cand.deadlineType,
    cand.locationMode,
    cand.locationLabel,
    JSON.stringify(["India (Pan-India)"]),
    JSON.stringify(["Pan-India"]),
    JSON.stringify(["All Disciplines"]),
    JSON.stringify([
      "Review eligibility & documents inside NAYORA",
      "Confirm prepared student details",
      "Submit on official portal",
      "Record confirmation reference in Application Tracker",
    ]),
    cand.officialUrl,
    cand.organization,
    cand.sourceUrl,
    cand.sourceId,
    sourceHash,
    oppStatus === "expired" ? "closed" : oppStatus,
    verificationStatus,
    today,
    JSON.stringify(cand.requiredDocuments),
    JSON.stringify([]),
    now
  );

  // Baseline country rule so deterministic eligibility engine evaluates cleanly
  db.prepare(`DELETE FROM eligibility_rules WHERE opportunity_id = ?`).run(oppId);
  db.prepare(
    `INSERT INTO eligibility_rules (
      id, opportunity_id, rule_key, label, operator, expected_values_json,
      severity, explanation, sort_order
    ) VALUES (?, ?, 'country_or_citizenship', 'Indian Student Eligibility', 'in', '["India"]', 'required', 'Open to Indian students meeting official source criteria.', 1)`
  ).run(`rule-${oppId}-1`, oppId);

  db.prepare(
    `UPDATE opportunity_candidates
     SET verification_status = 'published',
         published_opportunity_id = ?,
         reviewer_notes = ?,
         reviewed_at = ?,
         reviewed_by = ?
     WHERE id = ?`
  ).run(
    oppId,
    params.reviewerNotes || cand.reviewerNotes,
    now,
    params.reviewerUserId,
    cand.id
  );

  // Build lightweight Opportunity DTO for notification matcher
  const ruleRows: EligibilityRule[] = [
    {
      id: `rule-${oppId}-1`,
      opportunityId: oppId,
      ruleKey: "country_or_citizenship",
      label: "Indian Student Eligibility",
      operator: "in",
      expectedValues: ["India"],
      severity: "required",
      explanation: "Open to Indian students meeting official source criteria.",
      sortOrder: 1,
    },
  ];
  const oppObj: Opportunity = {
    id: oppId,
    slug,
    title: cand.title,
    organization: cand.organization,
    category: cand.category,
    summary: cand.summary,
    description: cand.description,
    whoCanApply: cand.whoCanApply,
    eligibilitySummary: cand.eligibilitySummary,
    educationRequirementText: "Check official student category & level",
    academicCriteriaText: "Verified per official source announcement",
    ageCriteriaText: "Check official portal age terms",
    incomeCriteriaText: "Check official portal income terms",
    locationRestrictionsText: cand.locationLabel,
    benefits: cand.benefits,
    financialBenefitType:
      cand.category === "internship" ? "monthly_stipend" : "tuition_grant",
    stipendOrAmountLabel: cand.stipendOrAmountLabel || "See official portal",
    applicationStartDate: cand.applicationStartDate || today,
    deadline: cand.deadline,
    deadlineType: cand.deadlineType,
    locationMode: cand.locationMode,
    locationLabel: cand.locationLabel,
    eligibleRegions: ["India (Pan-India)"],
    eligibleStates: ["Pan-India"],
    eligibleCourses: ["All Disciplines"],
    applicationProcess: [],
    officialUrl: cand.officialUrl,
    sourceName: cand.organization,
    sourceUrl: cand.sourceUrl,
    verificationStatus,
    opportunityStatus:
      oppStatus === "expired"
        ? "closed"
        : oppStatus === "rolling"
          ? "open"
          : oppStatus,
    lastVerifiedAt: today,
    requiredDocuments: cand.requiredDocuments,
    terminologyGlossary: [],
    featured: false,
    rules: ruleRows,
  };

  const notifiedStudents =
    verificationStatus === "verified_source"
      ? notifyMatchingStudentsForOpportunity(oppObj)
      : 0;

  return { opportunityId: oppId, slug, notifiedStudents };
}

export function rejectCandidate(
  candidateId: string,
  reviewerUserId: string,
  reviewerNotes: string
): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE opportunity_candidates
       SET verification_status = 'rejected', reviewer_notes = ?, reviewed_at = ?, reviewed_by = ?
       WHERE id = ?`
    )
    .run(reviewerNotes, new Date().toISOString(), reviewerUserId, candidateId);
  return Number(res.changes) > 0;
}

export function createAdminOpportunityDirect(input: {
  title: string;
  organization: string;
  category: OpportunityCategory;
  summary: string;
  description: string;
  whoCanApply: string;
  eligibilitySummary: string;
  stipendOrAmountLabel: string;
  applicationStartDate: string;
  deadline: string;
  deadlineType: "fixed" | "rolling";
  locationMode: LocationMode;
  locationLabel: string;
  officialUrl: string;
  sourceUrl: string;
  requiredDocuments: string[];
  verificationStatus: Opportunity["verificationStatus"];
}): { id: string; slug: string; notifiedStudents: number } {
  const db = getDb();
  const now = new Date().toISOString();
  const today = getTodayIsoDate();
  const id = `opp-admin-${crypto.randomUUID().slice(0, 8)}`;
  const slug = slugifyTitle(input.title);
  const hash = computeCandidateExternalKey(input.title, input.officialUrl);
  const oppStatus = getOpportunityLifecycleStatus(
    { deadline: input.deadline, deadlineType: input.deadlineType },
    today
  );

  db.prepare(
    `INSERT INTO opportunities (
      id, slug, title, organization, category, summary, description,
      who_can_apply, eligibility_summary, education_requirement_text,
      academic_criteria_text, age_criteria_text, income_criteria_text,
      location_restrictions_text, benefits_json, financial_benefit_type,
      stipend_or_amount_label, application_start_date, deadline, deadline_type,
      location_mode, location_label, eligible_regions_json, eligible_states_json,
      eligible_courses_json, application_process_json, official_url,
      source_name, source_url, source_type, source_hash,
      opportunity_status, is_published, admin_locked,
      verification_status, last_verified_at, required_documents_json,
      terminology_glossary_json, featured, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin_import', ?, ?, 1, 1, ?, ?, ?, '[]', 0, ?)`
  ).run(
    id,
    slug,
    input.title.trim(),
    input.organization.trim(),
    input.category,
    input.summary.trim(),
    input.description.trim() || input.summary.trim(),
    input.whoCanApply.trim(),
    input.eligibilitySummary.trim() || input.whoCanApply.trim(),
    "See eligibility breakdown",
    "Per official announcement",
    "Per official announcement",
    "Per official announcement",
    input.locationLabel.trim() || "India (Pan-India)",
    JSON.stringify([input.stipendOrAmountLabel.trim() || "Official benefit"]),
    input.category === "internship" ? "monthly_stipend" : "tuition_grant",
    input.stipendOrAmountLabel.trim() || "See official portal",
    input.applicationStartDate.trim() || today,
    input.deadline.trim() || "rolling",
    input.deadlineType,
    input.locationMode,
    input.locationLabel.trim() || "India (Pan-India)",
    JSON.stringify(["India (Pan-India)"]),
    JSON.stringify(["Pan-India"]),
    JSON.stringify(["All Disciplines"]),
    JSON.stringify([
      "Check NAYORA eligibility and document checklist",
      "Prepare application details",
      "Complete submission via official portal",
    ]),
    input.officialUrl.trim(),
    input.organization.trim(),
    input.sourceUrl.trim() || input.officialUrl.trim(),
    hash,
    oppStatus === "expired" ? "closed" : oppStatus,
    input.verificationStatus,
    today,
    JSON.stringify(input.requiredDocuments),
    now
  );

  db.prepare(
    `INSERT INTO eligibility_rules (
      id, opportunity_id, rule_key, label, operator, expected_values_json,
      severity, explanation, sort_order
    ) VALUES (?, ?, 'country_or_citizenship', 'Indian Student Eligibility', 'in', '["India"]', 'required', 'Verified official Indian student opportunity.', 1)`
  ).run(`rule-${id}-1`, id);

  let notifiedStudents = 0;
  if (input.verificationStatus === "verified_source") {
    notifiedStudents = notifyMatchingStudentsForOpportunity({
      id,
      slug,
      title: input.title.trim(),
      organization: input.organization.trim(),
      category: input.category,
      summary: input.summary.trim(),
      description: input.description.trim() || input.summary.trim(),
      whoCanApply: input.whoCanApply.trim(),
      eligibilitySummary: input.eligibilitySummary.trim(),
      educationRequirementText: "See eligibility breakdown",
      academicCriteriaText: "Per official announcement",
      ageCriteriaText: "Per official announcement",
      incomeCriteriaText: "Per official announcement",
      locationRestrictionsText: input.locationLabel.trim(),
      benefits: [input.stipendOrAmountLabel.trim()],
      financialBenefitType:
        input.category === "internship" ? "monthly_stipend" : "tuition_grant",
      stipendOrAmountLabel: input.stipendOrAmountLabel.trim(),
      applicationStartDate: input.applicationStartDate.trim() || today,
      deadline: input.deadline.trim() || "rolling",
      deadlineType: input.deadlineType,
      locationMode: input.locationMode,
      locationLabel: input.locationLabel.trim(),
      eligibleRegions: ["India (Pan-India)"],
      eligibleStates: ["Pan-India"],
      eligibleCourses: ["All Disciplines"],
      applicationProcess: [],
      officialUrl: input.officialUrl.trim(),
      sourceName: input.organization.trim(),
      sourceUrl: input.sourceUrl.trim() || input.officialUrl.trim(),
      verificationStatus: input.verificationStatus,
      lastVerifiedAt: today,
      requiredDocuments: input.requiredDocuments,
      terminologyGlossary: [],
      featured: false,
      rules: [
        {
          id: `rule-${id}-1`,
          opportunityId: id,
          ruleKey: "country_or_citizenship",
          label: "Indian Student Eligibility",
          operator: "in",
          expectedValues: ["India"],
          severity: "required",
          explanation: "Verified official Indian student opportunity.",
          sortOrder: 1,
        },
      ],
    });
  }

  return { id, slug, notifiedStudents };
}

export function updateOpportunityAdmin(
  opportunityId: string,
  updates: {
    title?: string;
    organization?: string;
    deadline?: string;
    deadlineType?: "fixed" | "rolling";
    officialUrl?: string;
    sourceUrl?: string;
    verificationStatus?: Opportunity["verificationStatus"];
    opportunityStatus?: Opportunity["opportunityStatus"];
    isPublished?: boolean;
  }
): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM opportunities WHERE id = ?`)
    .get(opportunityId);
  if (!row) return false;

  const nextTitle = updates.title?.trim() || String(row.title);
  const nextOrg = updates.organization?.trim() || String(row.organization);
  const nextDeadline = updates.deadline?.trim() || String(row.deadline);
  const nextDeadlineType =
    updates.deadlineType ||
    (row.deadline_type === "fixed" ? "fixed" : "rolling");
  const nextOfficialUrl =
    updates.officialUrl?.trim() || String(row.official_url);
  const nextSourceUrl =
    updates.sourceUrl?.trim() || String(row.source_url || nextOfficialUrl);
  const nextVer =
    updates.verificationStatus ||
    (row.verification_status as Opportunity["verificationStatus"]);
  const nextStatus =
    updates.opportunityStatus ||
    (nextVer === "expired"
      ? "closed"
      : (row.opportunity_status as Opportunity["opportunityStatus"]) || "open");
  const nextPub =
    updates.isPublished !== undefined
      ? updates.isPublished
        ? 1
        : 0
      : Number(row.is_published ?? 1);

  db.prepare(
    `UPDATE opportunities
     SET title = ?, organization = ?, deadline = ?, deadline_type = ?,
         official_url = ?, source_url = ?, verification_status = ?,
         opportunity_status = ?, is_published = ?, admin_locked = 1,
         last_verified_at = ?
     WHERE id = ?`
  ).run(
    nextTitle,
    nextOrg,
    nextDeadline,
    nextDeadlineType,
    nextOfficialUrl,
    nextSourceUrl,
    nextVer,
    nextStatus,
    nextPub,
    getTodayIsoDate(),
    opportunityId
  );
  return true;
}

export function submitOpportunityReport(params: {
  opportunityId: string;
  userId: string | null;
  reason: string;
  details: string;
}): OpportunityReportRecord {
  const db = getDb();
  const id = `rep-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO opportunity_reports (
      id, opportunity_id, user_id, reason, details, status, resolution_notes, created_at
    ) VALUES (?, ?, ?, ?, ?, 'open', '', ?)`
  ).run(
    id,
    params.opportunityId,
    params.userId,
    params.reason.trim().slice(0, 120),
    params.details.trim().slice(0, 1500),
    now
  );

  // Flag opportunity status cleanly for admin verification review
  db.prepare(
    `UPDATE opportunities SET opportunity_status = 'needs_verification' WHERE id = ?`
  ).run(params.opportunityId);

  return {
    id,
    opportunityId: params.opportunityId,
    userId: params.userId,
    reason: params.reason.trim().slice(0, 120),
    details: params.details.trim().slice(0, 1500),
    status: "open",
    resolutionNotes: "",
    createdAt: now,
    resolvedAt: null,
  };
}

export function listOpportunityReports(): OpportunityReportRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, o.title AS opportunity_title
       FROM opportunity_reports r
       LEFT JOIN opportunities o ON o.id = r.opportunity_id
       ORDER BY r.created_at DESC
       LIMIT 50`
    )
    .all();

  return rows.map((r) => ({
    id: String(r.id),
    opportunityId: String(r.opportunity_id),
    opportunityTitle: r.opportunity_title ? String(r.opportunity_title) : undefined,
    userId: r.user_id ? String(r.user_id) : null,
    reason: String(r.reason),
    details: String(r.details),
    status: (r.status as OpportunityReportRecord["status"]) || "open",
    resolutionNotes: String(r.resolution_notes ?? ""),
    createdAt: String(r.created_at),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
  }));
}

export function resolveOpportunityReport(
  reportId: string,
  status: "resolved" | "dismissed",
  resolutionNotes: string
): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE opportunity_reports SET status = ?, resolution_notes = ?, resolved_at = ? WHERE id = ?`
    )
    .run(status, resolutionNotes, now, reportId);
  return Number(res.changes) > 0;
}

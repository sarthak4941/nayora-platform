"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Flag,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  Opportunity,
  OpportunityCandidateRecord,
  OpportunityCategory,
  OpportunityIngestionLogRecord,
  OpportunityReportRecord,
  OpportunitySourceRecord,
} from "@/types";
import { useSession } from "./SessionProvider";

interface AdminHealthPayload {
  storage: {
    mode: string;
    dbPath: string;
    isServerless: boolean;
    persistentAcrossDeploys: boolean;
  };
  objectStorage: {
    provider: string;
    encryptedAtRest: boolean;
    publicAccessDisabled: boolean;
    vercelBlobConfigured: boolean;
    dedicatedEncryptionKeyConfigured: boolean;
  };
  managedConfig: {
    tursoConfigured: boolean;
    blobConfigured: boolean;
    adminEmailsConfigured: boolean;
    adminAccessKeyConfigured: boolean;
    cronSecretConfigured: boolean;
    emailProviderConfigured: boolean;
    emailSenderConfigured?: boolean;
    smsProviderConfigured?: boolean;
  };
  geminiConfigured: boolean;
}

interface AdminClientProps {
  authenticated: boolean;
  isAdmin: boolean;
  userEmail?: string;
  initialSources?: OpportunitySourceRecord[];
  initialCandidates?: OpportunityCandidateRecord[];
  initialLogs?: OpportunityIngestionLogRecord[];
  initialReports?: OpportunityReportRecord[];
  initialOpportunities?: Opportunity[];
  initialHealth?: AdminHealthPayload | null;
}

const CATEGORIES: OpportunityCategory[] = [
  "scholarship",
  "fellowship",
  "internship",
  "competition",
  "government_scheme",
  "mentorship",
  "skill_development",
];

type TabKey = "candidates" | "sources" | "catalog" | "health";

export function AdminClient({
  authenticated,
  isAdmin: initialIsAdmin,
  userEmail,
  initialSources = [],
  initialCandidates = [],
  initialLogs = [],
  initialReports = [],
  initialOpportunities = [],
  initialHealth = null,
}: AdminClientProps) {
  const router = useRouter();
  const { refreshSession } = useSession();

  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [accessKey, setAccessKey] = useState("");
  const [elevating, setElevating] = useState(false);

  const [tab, setTab] = useState<TabKey>("candidates");
  const [sources, setSources] =
    useState<OpportunitySourceRecord[]>(initialSources);
  const [candidates, setCandidates] =
    useState<OpportunityCandidateRecord[]>(initialCandidates);
  const [logs, setLogs] =
    useState<OpportunityIngestionLogRecord[]>(initialLogs);
  const [reports, setReports] =
    useState<OpportunityReportRecord[]>(initialReports);
  const [opportunities, setOpportunities] =
    useState<Opportunity[]>(initialOpportunities);
  const [health, setHealth] = useState<AdminHealthPayload | null>(
    initialHealth
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");

  // Import candidate / direct opportunity form state
  const [candTitle, setCandTitle] = useState("");
  const [candOrg, setCandOrg] = useState("");
  const [candCategory, setCandCategory] =
    useState<OpportunityCategory>("scholarship");
  const [candOfficialUrl, setCandOfficialUrl] = useState("");
  const [candSourceUrl, setCandSourceUrl] = useState("");
  const [candDeadline, setCandDeadline] = useState("rolling");
  const [candDeadlineType, setCandDeadlineType] = useState<"fixed" | "rolling">(
    "rolling"
  );
  const [candAmount, setCandAmount] = useState("");
  const [candLocation, setCandLocation] = useState("India (Pan-India)");
  const [candSummary, setCandSummary] = useState("");
  const [candDocsCsv, setCandDocsCsv] = useState(
    "Academic Marksheet, Bonafide Student ID"
  );
  const [urlCheckNote, setUrlCheckNote] = useState("");

  // Add Source form state
  const [srcName, setSrcName] = useState("");
  const [srcProviderType, setSrcProviderType] = useState("Official Portal");
  const [srcBaseUrl, setSrcBaseUrl] = useState("");
  const [srcFeedUrl, setSrcFeedUrl] = useState("");
  const [srcAccessMode, setSrcAccessMode] = useState<
    "rss" | "json_feed" | "html_meta" | "manual_review"
  >("rss");

  // Catalog filter
  const [catalogSearch, setCatalogSearch] = useState("");

  const reloadAdminData = async () => {
    setBusyAction("reload");
    try {
      const res = await fetch("/api/admin/opportunities", {
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        sources?: OpportunitySourceRecord[];
        candidates?: OpportunityCandidateRecord[];
        logs?: OpportunityIngestionLogRecord[];
        reports?: OpportunityReportRecord[];
        opportunities?: Opportunity[];
        health?: AdminHealthPayload;
      };
      if (data.sources) setSources(data.sources);
      if (data.candidates) setCandidates(data.candidates);
      if (data.logs) setLogs(data.logs);
      if (data.reports) setReports(data.reports);
      if (data.opportunities) setOpportunities(data.opportunities);
      if (data.health) setHealth(data.health);
    } finally {
      setBusyAction(null);
    }
  };

  const handleElevateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNoticeMsg("");
    if (!accessKey.trim()) {
      setErrorMsg("Enter the server-configured ADMIN_ACCESS_KEY.");
      return;
    }
    setElevating(true);
    try {
      const res = await fetch("/api/admin/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ accessKey: accessKey.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Admin verification failed.");
        return;
      }
      setIsAdmin(true);
      setAccessKey("");
      setNoticeMsg("Admin access unlocked for this account.");
      await refreshSession();
      await reloadAdminData();
      router.refresh();
    } catch {
      setErrorMsg("Network error while verifying admin key.");
    } finally {
      setElevating(false);
    }
  };

  const runAdminPost = async (
    actionKey: string,
    payload: Record<string, unknown>,
    successText: string
  ) => {
    setBusyAction(actionKey);
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const res = await fetch("/api/admin/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setErrorMsg(String(data.error || "Admin operation failed."));
        return null;
      }
      setNoticeMsg(successText);
      await reloadAdminData();
      window.dispatchEvent(new Event("nayora:activity-updated"));
      return data;
    } catch {
      setErrorMsg("Network error communicating with admin API.");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyUrl = async () => {
    setUrlCheckNote("");
    setErrorMsg("");
    if (!candOfficialUrl.trim()) {
      setErrorMsg("Enter an official URL first.");
      return;
    }
    setBusyAction("verify_url");
    try {
      const res = await fetch("/api/admin/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "verify_url",
          url: candOfficialUrl.trim(),
        }),
      });
      const data = (await res.json()) as {
        verification?: {
          reachable: boolean;
          httpStatus: number | null;
          pageTitle?: string;
          note: string;
        };
        error?: string;
      };
      if (!res.ok || !data.verification) {
        setErrorMsg(data.error || "URL check failed.");
        return;
      }
      const v = data.verification;
      setUrlCheckNote(
        `HTTP ${v.httpStatus ?? "N/A"} · ${v.reachable ? "Reachable" : "Not Reachable"} — ${v.note}${
          v.pageTitle ? ` (Page Title: "${v.pageTitle}")` : ""
        }`
      );
      if (!candTitle.trim() && v.pageTitle) {
        setCandTitle(v.pageTitle);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportCandidate = async (
    e: React.FormEvent,
    publishDirectly = false
  ) => {
    e.preventDefault();
    if (!candTitle.trim() || !candOrg.trim() || !candOfficialUrl.trim()) {
      setErrorMsg("Title, Organization, and Official URL are required.");
      return;
    }
    const result = await runAdminPost(
      publishDirectly ? "direct_publish" : "import_candidate",
      {
        action: publishDirectly ? "create_opportunity" : "import_candidate",
        title: candTitle.trim(),
        organization: candOrg.trim(),
        category: candCategory,
        officialUrl: candOfficialUrl.trim(),
        sourceUrl: candSourceUrl.trim() || candOfficialUrl.trim(),
        deadline: candDeadline.trim() || "rolling",
        deadlineType: candDeadlineType,
        stipendOrAmountLabel: candAmount.trim() || "See official portal",
        locationLabel: candLocation.trim() || "India (Pan-India)",
        summary: candSummary.trim() || candTitle.trim(),
        requiredDocumentsText: candDocsCsv,
        verifyUrlNow: true,
      },
      publishDirectly
        ? `Published "${candTitle.trim()}" directly as Verified Source.`
        : `Imported "${candTitle.trim()}" into Review Queue.`
    );
    if (result) {
      setCandTitle("");
      setCandOrg("");
      setCandOfficialUrl("");
      setCandSourceUrl("");
      setCandSummary("");
      setCandAmount("");
      setUrlCheckNote("");
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await runAdminPost(
      "add_source",
      {
        action: "add_source",
        name: srcName.trim(),
        providerType: srcProviderType.trim(),
        baseUrl: srcBaseUrl.trim(),
        feedUrl: srcFeedUrl.trim() || srcBaseUrl.trim(),
        accessMode: srcAccessMode,
      },
      `Added official source "${srcName.trim()}".`
    );
    if (res) {
      setSrcName("");
      setSrcBaseUrl("");
      setSrcFeedUrl("");
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return opportunities;
    return opportunities.filter((o) =>
      `${o.title} ${o.organization} ${o.slug}`.toLowerCase().includes(q)
    );
  }, [opportunities, catalogSearch]);

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="nayora-panel rounded-2xl p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-[var(--ny-gold-text)]" />
          <h1 className="mt-4 font-display text-2xl font-bold text-[var(--ny-text)]">
            Admin Authorization Required
          </h1>
          <p className="mt-2 text-sm text-[var(--ny-text-secondary)]">
            Sign in with an administrator account to access NAYORA&apos;s Source
            Ingestion &amp; Opportunity Moderation Portal.
          </p>
          <Link
            href="/auth?next=/admin"
            className="nayora-btn-primary mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
          >
            <span>Sign In to Continue</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <div className="nayora-panel rounded-2xl p-7 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <span className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--ny-gold-text)]">
                Protected Admin Endpoint
              </span>
              <h1 className="mt-0.5 font-display text-xl font-bold text-[var(--ny-text)]">
                Unlock Admin Source &amp; Catalog Controls
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ny-text-muted)]">
                Signed in as <strong>{userEmail}</strong> (student role).
                Student accounts cannot publish opportunities or inspect source
                logs unless elevated via server{" "}
                <code className="font-mono-code">NAYORA_ADMIN_EMAILS</code> or{" "}
                <code className="font-mono-code">ADMIN_ACCESS_KEY</code>.
              </p>
            </div>
          </div>

          <form onSubmit={handleElevateAdmin} className="space-y-3">
            <label
              htmlFor="admin-access-key"
              className="block text-xs font-medium text-[var(--ny-text-secondary)]"
            >
              Server Admin Access Key
            </label>
            <input
              id="admin-access-key"
              type="password"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              placeholder="Enter ADMIN_ACCESS_KEY configured in server env..."
              className="nayora-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
            {errorMsg && (
              <p className="rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3 py-2 text-xs text-[var(--ny-danger-text)]">
                {errorMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={elevating}
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:opacity-60"
            >
              {elevating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span>Verify &amp; Unlock Admin Portal</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="nayora-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--ny-accent-text)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              NAYORA Source Ingestion &amp; Catalog Admin
            </span>
            <h1 className="mt-3 font-display text-2xl font-bold text-[var(--ny-text)] sm:text-3xl">
              Live Opportunity Intelligence &amp; Moderation Desk
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[var(--ny-text-secondary)]">
              Verify official scholarship/internship URLs, ingest RSS/JSON/HTML
              sources responsibly, approve reviewed records into the catalog,
              trigger matching student alerts, and monitor storage health.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAdminPost(
                  "refresh_lifecycles",
                  { action: "refresh_lifecycles" },
                  "Updated opportunity lifecycle statuses (Open / Closing Soon / Expired)."
                )
              }
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Lifecycles</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAdminPost(
                  "sync_all",
                  { action: "sync_all" },
                  "Synced all enabled official sources."
                )
              }
              className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {busyAction === "sync_all" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              <span>Sync All Enabled Sources</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--ny-border)] pt-4">
          {(
            [
              {
                key: "candidates",
                label: `Ingestion & Queue (${candidates.length})`,
              },
              {
                key: "sources",
                label: `Official Sources & Cron (${sources.length})`,
              },
              {
                key: "catalog",
                label: `Catalog & Reports (${opportunities.length} / ${reports.filter((r) => r.status === "open").length} open)`,
              },
              { key: "health", label: "Storage & Env Health" },
            ] as Array<{ key: TabKey; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === item.key
                  ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                  : "border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)] hover:text-[var(--ny-text)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-4 text-xs text-[var(--ny-danger-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-4 text-xs text-[var(--ny-accent-text)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* TAB 1: INGESTION & CANDIDATE REVIEW QUEUE */}
      {tab === "candidates" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => handleImportCandidate(e, false)}
            className="nayora-panel rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
                Verify Official URL &amp; Import Opportunity Candidate
              </h2>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                Validate reachability via SSRF-safe HTTP check (respects logins
                &amp; CAPTCHAs), then queue for review or publish directly.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Opportunity Title *
                </label>
                <input
                  type="text"
                  value={candTitle}
                  onChange={(e) => setCandTitle(e.target.value)}
                  placeholder="e.g., NSP Central Sector Scholarship 2026"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Issuing Organization *
                </label>
                <input
                  type="text"
                  value={candOrg}
                  onChange={(e) => setCandOrg(e.target.value)}
                  placeholder="e.g., Ministry of Education / AICTE"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Category
                </label>
                <select
                  value={candCategory}
                  onChange={(e) =>
                    setCandCategory(e.target.value as OpportunityCategory)
                  }
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Official Application URL *
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="url"
                    value={candOfficialUrl}
                    onChange={(e) => setCandOfficialUrl(e.target.value)}
                    placeholder="https://scholarships.gov.in/"
                    className="nayora-input flex-1 rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyUrl}
                    disabled={busyAction === "verify_url"}
                    className="nayora-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Check URL</span>
                  </button>
                </div>
                {urlCheckNote && (
                  <p className="mt-1 text-[11px] text-[var(--ny-accent-text)]">
                    {urlCheckNote}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Source Notification URL (Optional)
                </label>
                <input
                  type="url"
                  value={candSourceUrl}
                  onChange={(e) => setCandSourceUrl(e.target.value)}
                  placeholder="https://.../notice.pdf"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Deadline Type
                </label>
                <select
                  value={candDeadlineType}
                  onChange={(e) =>
                    setCandDeadlineType(e.target.value as "fixed" | "rolling")
                  }
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="rolling">Rolling</option>
                  <option value="fixed">Fixed Date (YYYY-MM-DD)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Deadline Date or Rolling
                </label>
                <input
                  type="text"
                  value={candDeadline}
                  onChange={(e) => setCandDeadline(e.target.value)}
                  placeholder="2026-12-31 or rolling"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Stipend / Benefit Label
                </label>
                <input
                  type="text"
                  value={candAmount}
                  onChange={(e) => setCandAmount(e.target.value)}
                  placeholder="e.g., INR 20,000 / year"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Location Label
                </label>
                <input
                  type="text"
                  value={candLocation}
                  onChange={(e) => setCandLocation(e.target.value)}
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Required Documents (Comma-separated)
                </label>
                <input
                  type="text"
                  value={candDocsCsv}
                  onChange={(e) => setCandDocsCsv(e.target.value)}
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Summary &amp; Key Eligibility Notes
                </label>
                <textarea
                  rows={2}
                  value={candSummary}
                  onChange={(e) => setCandSummary(e.target.value)}
                  placeholder="Concise summary of scheme benefits and official eligibility rules..."
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={busyAction !== null}
                className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Queue Candidate for Review</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={(e) => handleImportCandidate(e, true)}
                className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                <span>Verify &amp; Publish Directly</span>
              </button>
            </div>
          </form>

          <div className="nayora-panel rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Ingested Candidates Review Queue ({candidates.length})
            </h2>
            {candidates.length === 0 ? (
              <p className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-muted)]">
                No queued candidates yet. Add a public RSS/JSON source or import
                an official opportunity above.
              </p>
            ) : (
              <div className="space-y-3">
                {candidates.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-[var(--ny-text)]">
                            {c.title}
                          </span>
                          <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                            {c.verificationStatus.replace(/_/g, " ")}
                          </span>
                          {c.sourceHttpStatus && (
                            <span className="font-mono-code text-[10px] text-[var(--ny-accent-text)]">
                              HTTP {c.sourceHttpStatus}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--ny-text-muted)]">
                          {c.organization} · {c.category} · Deadline:{" "}
                          {c.deadline}
                        </p>
                      </div>

                      {c.verificationStatus !== "published" &&
                        c.verificationStatus !== "rejected" && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                runAdminPost(
                                  `approve_${c.id}`,
                                  {
                                    action: "approve_candidate",
                                    candidateId: c.id,
                                    markVerified: true,
                                  },
                                  `Published "${c.title}" and triggered matching student notifications.`
                                )
                              }
                              className="nayora-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Approve &amp; Publish</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                runAdminPost(
                                  `reject_${c.id}`,
                                  {
                                    action: "reject_candidate",
                                    candidateId: c.id,
                                  },
                                  `Rejected candidate "${c.title}".`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ny-danger-text)]"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        )}
                    </div>

                    <p className="text-[var(--ny-text-secondary)]">
                      {c.summary}
                    </p>
                    <a
                      href={c.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono-code text-[11px] text-[var(--ny-gold-text)] hover:underline"
                    >
                      <span>{c.officialUrl}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: OFFICIAL SOURCES & CRON LOGS */}
      {tab === "sources" && (
        <div className="space-y-6">
          <div className="nayora-panel rounded-2xl p-6 space-y-4">
            <div className="rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)]/50 p-3.5 text-xs">
              <p className="font-semibold text-[var(--ny-text)]">
                Automated Production Scheduler:{" "}
                <span className="font-mono-code">0 6 * * *</span> (Daily at
                06:00 UTC / 11:30 AM IST)
              </p>
              <p className="mt-1 text-[11px] text-[var(--ny-text-secondary)]">
                Invokes <code className="font-mono-code">/api/cron/ingest</code>{" "}
                authenticated by Vercel <code className="font-mono-code">CRON_SECRET</code>{" "}
                ({health?.managedConfig.cronSecretConfigured ? "configured" : "not configured yet"}).
                Compatible with both Vercel Hobby and Pro plans.
              </p>
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Configured Official Sources ({sources.length})
            </h2>
            <div className="space-y-2.5">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--ny-text)]">
                        {src.name}
                      </span>
                      <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2 py-0.5 text-[10px]">
                        {src.accessMode}
                      </span>
                      <span className="rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2 py-0.5 text-[10px] text-[var(--ny-accent-text)]">
                        {src.lastStatus}
                      </span>
                    </div>
                    <p className="mt-1 truncate font-mono-code text-[11px] text-[var(--ny-text-muted)]">
                      {src.feedUrl}
                      {src.lastSyncedAt
                        ? ` · Last synced: ${src.lastSyncedAt.slice(0, 16).replace("T", " ")}`
                        : ""}
                    </p>
                    {src.lastError && (
                      <p className="mt-1 text-[11px] text-[var(--ny-danger-text)]">
                        {src.lastError}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAdminPost(
                        `sync_${src.id}`,
                        { action: "sync_source", sourceId: src.id },
                        `Synced source "${src.name}".`
                      )
                    }
                    className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Sync Source</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleAddSource}
            className="nayora-panel rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Add Official RSS / JSON Feed / Metadata Source
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Source Name *
                </label>
                <input
                  type="text"
                  required
                  value={srcName}
                  onChange={(e) => setSrcName(e.target.value)}
                  placeholder="e.g., Ministry Youth Opportunities RSS"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Provider Type
                </label>
                <input
                  type="text"
                  value={srcProviderType}
                  onChange={(e) => setSrcProviderType(e.target.value)}
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Access Mode
                </label>
                <select
                  value={srcAccessMode}
                  onChange={(e) =>
                    setSrcAccessMode(
                      e.target.value as
                        | "rss"
                        | "json_feed"
                        | "html_meta"
                        | "manual_review"
                    )
                  }
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="rss">RSS / Atom Feed</option>
                  <option value="json_feed">JSON API Feed</option>
                  <option value="html_meta">Public HTML Reachability Check</option>
                  <option value="manual_review">Manual Admin Review</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Base Portal URL *
                </label>
                <input
                  type="url"
                  required
                  value={srcBaseUrl}
                  onChange={(e) => setSrcBaseUrl(e.target.value)}
                  placeholder="https://example.gov.in"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                  Feed URL (Optional, defaults to Base URL)
                </label>
                <input
                  type="url"
                  value={srcFeedUrl}
                  onChange={(e) => setSrcFeedUrl(e.target.value)}
                  placeholder="https://example.gov.in/feed.xml"
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Official Source</span>
            </button>
          </form>

          <div className="nayora-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Recent Ingestion &amp; Cron Logs ({logs.length})
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-[var(--ny-text-muted)]">
                No sync runs logged yet.
              </p>
            ) : (
              <div className="space-y-2">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[var(--ny-text)]">
                        {log.sourceName || "Source"}
                      </span>{" "}
                      <span className="text-[var(--ny-text-muted)]">
                        ({log.triggerType}) · Found {log.discoveredCount} · Added{" "}
                        {log.newCandidatesCount} · Duplicate{" "}
                        {log.duplicateCount}
                      </span>
                      {log.errorMessage && (
                        <p className="text-[11px] text-[var(--ny-danger-text)]">
                          {log.errorMessage}
                        </p>
                      )}
                    </div>
                    <span className="font-mono-code text-[11px] text-[var(--ny-text-muted)]">
                      {log.status} · {log.startedAt.slice(0, 16).replace("T", " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CATALOG & STUDENT REPORTS */}
      {tab === "catalog" && (
        <div className="space-y-6">
          <div className="nayora-panel rounded-2xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--ny-text)]">
              <Flag className="h-4 w-4 text-[var(--ny-gold-text)]" />
              <span>Student Issue Reports ({reports.length})</span>
            </h2>
            {reports.length === 0 ? (
              <p className="text-xs text-[var(--ny-text-muted)]">
                No broken-link or misinformation reports submitted yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[var(--ny-text)]">
                          {rep.opportunityTitle}
                        </span>{" "}
                        <span className="rounded-full border border-[var(--ny-border-strong)] px-2 py-0.5 text-[10px]">
                          {rep.reason} · {rep.status}
                        </span>
                      </div>
                      {rep.status === "open" && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              runAdminPost(
                                `resolve_${rep.id}`,
                                {
                                  action: "resolve_report",
                                  reportId: rep.id,
                                  status: "resolved",
                                  resolutionNotes: "Reviewed and resolved by admin.",
                                },
                                "Marked report as resolved."
                              )
                            }
                            className="nayora-btn-primary rounded-lg px-3 py-1 text-[11px]"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              runAdminPost(
                                `dismiss_${rep.id}`,
                                {
                                  action: "resolve_report",
                                  reportId: rep.id,
                                  status: "dismissed",
                                },
                                "Dismissed report."
                              )
                            }
                            className="nayora-btn-secondary rounded-lg px-3 py-1 text-[11px]"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[var(--ny-text-secondary)]">
                      {rep.details}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="nayora-panel rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
                Catalog Visibility &amp; Verification Status (
                {filteredCatalog.length})
              </h2>
              <input
                type="search"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter catalog..."
                className="nayora-input w-full max-w-xs rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-2.5">
              {filteredCatalog.map((opp) => (
                <div
                  key={opp.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/opportunities/${opp.slug}`}
                        className="font-semibold text-[var(--ny-text)] hover:text-[var(--ny-accent-text)]"
                      >
                        {opp.title}
                      </Link>
                      <span className="rounded-full border border-[var(--ny-border-strong)] px-2 py-0.5 text-[10px]">
                        {opp.verificationStatus}
                      </span>
                      {opp.isPublished === false && (
                        <span className="rounded-full border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2 py-0.5 text-[10px] text-[var(--ny-danger-text)]">
                          Unpublished
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ny-text-muted)]">
                      {opp.organization} · Deadline: {opp.deadline} · Source:{" "}
                      {opp.sourceName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Verification status for ${opp.title}`}
                      value={opp.verificationStatus}
                      onChange={(e) =>
                        runAdminPost(
                          `ver_${opp.id}`,
                          {
                            action: "update_opportunity",
                            opportunityId: opp.id,
                            verificationStatus: e.target.value,
                          },
                          `Updated verification status for "${opp.title}".`
                        )
                      }
                      className="nayora-input rounded-lg px-2.5 py-1 text-[11px]"
                    >
                    <option value="verified_source">Verified Source</option>
                    <option value="demonstration_record">
                      Demonstration Record
                    </option>
                    <option value="unverified">Unverified</option>
                    <option value="expired">Expired</option>
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        runAdminPost(
                          `pub_${opp.id}`,
                          {
                            action: "update_opportunity",
                            opportunityId: opp.id,
                            isPublished: opp.isPublished === false,
                          },
                          opp.isPublished === false
                            ? `Published "${opp.title}".`
                            : `Unpublished "${opp.title}".`
                        )
                      }
                      className="nayora-btn-secondary rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                    >
                      {opp.isPublished === false ? "Publish" : "Unpublish"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SYSTEM & STORAGE HEALTH */}
      {tab === "health" && health && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="nayora-panel rounded-2xl p-6 space-y-3 text-xs">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ny-text)]">
              <Database className="h-4 w-4 text-[var(--ny-accent-text)]" />
              <span>Database &amp; Encrypted Document Storage</span>
            </h2>
            <dl className="space-y-2">
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">SQLite Mode</dt>
                <dd className="font-mono-code text-[var(--ny-text)]">
                  {health.storage.mode}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">DB Persistent</dt>
                <dd className="font-semibold text-[var(--ny-text)]">
                  {health.storage.persistentAcrossDeploys
                    ? "Yes"
                    : "Ephemeral (/tmp)"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">Vault Provider</dt>
                <dd className="font-mono-code text-[var(--ny-text)]">
                  {health.objectStorage.provider} (AES-256-GCM:{" "}
                  {health.objectStorage.encryptedAtRest ? "ON" : "OFF"})
                </dd>
              </div>
            </dl>
            <p className="text-[11px] leading-relaxed text-[var(--ny-text-muted)]">
              Private document uploads never touch public web folders (
              {health.objectStorage.publicAccessDisabled
                ? "publicAccessDisabled: true"
                : "check config"}
              ). SQLite path:{" "}
              <span className="font-mono-code">{health.storage.dbPath}</span>
            </p>
          </div>

          <div className="nayora-panel rounded-2xl p-6 space-y-3 text-xs">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ny-text)]">
              <KeyRound className="h-4 w-4 text-[var(--ny-gold-text)]" />
              <span>Production Readiness Environment Flags</span>
            </h2>
            <ul className="space-y-2">
              {[
                {
                  name: "GEMINI_API_KEY",
                  ok: health.geminiConfigured,
                  desc: "Live Copilot & Vision Document OCR",
                },
                {
                  name: "BLOB_READ_WRITE_TOKEN",
                  ok: health.managedConfig.blobConfigured,
                  desc: "Managed private Vercel Blob document storage",
                },
                {
                  name: "TURSO_DATABASE_URL",
                  ok: health.managedConfig.tursoConfigured,
                  desc: "Managed remote LibSQL database",
                },
                {
                  name: "CRON_SECRET",
                  ok: health.managedConfig.cronSecretConfigured,
                  desc: "Scheduled 12-hour source sync endpoint protection",
                },
                {
                  name: "ADMIN_ACCESS_KEY",
                  ok: health.managedConfig.adminAccessKeyConfigured,
                  desc: "Role elevation & protected moderation key",
                },
                {
                  name: "RESEND_API_KEY",
                  ok: health.managedConfig.emailProviderConfigured,
                  desc: "Live Email OTP & student email notifications",
                },
                {
                  name: "NAYORA_EMAIL_FROM / EMAIL_FROM",
                  ok: Boolean(health.managedConfig.emailSenderConfigured),
                  desc: "Verified custom sender email for student OTP delivery",
                },
                {
                  name: "TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_VERIFY_SERVICE_SID / TWILIO_FROM_NUMBER",
                  ok: Boolean(health.managedConfig.smsProviderConfigured),
                  desc: "Live Mobile SMS OTP authentication",
                },
              ].map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3 py-2"
                >
                  <div>
                    <p className="font-mono-code font-semibold text-[var(--ny-text)]">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-[var(--ny-text-muted)]">
                      {item.desc}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.ok
                        ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                        : "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                    }`}
                  >
                    {item.ok ? "Configured" : "Not Set"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

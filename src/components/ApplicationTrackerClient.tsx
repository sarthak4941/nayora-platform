"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  ApplicationDocumentRecord,
  ApplicationPriority,
  ApplicationRecord,
  ApplicationStatus,
  Opportunity,
} from "@/types";
import {
  ApplicationTypeBadge,
  CategoryBadge,
  DeadlineBadge,
} from "./StatusBadges";
import { DemoSessionButton } from "./DemoSessionButton";
import { useSession } from "./SessionProvider";

const STATUS_OPTIONS: Array<{ value: ApplicationStatus; label: string }> = [
  { value: "saved", label: "Saved" },
  { value: "preparing", label: "Preparing" },
  { value: "ready_to_apply", label: "Ready to Apply" },
  { value: "submitted", label: "Applied / Submitted" },
  { value: "in_review", label: "Under Review" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "interview", label: "Interview" },
  { value: "accepted", label: "Accepted" },
  { value: "selected", label: "Selected" },
  { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" },
];

const PRIORITY_OPTIONS: Array<{ value: ApplicationPriority; label: string }> = [
  { value: "high", label: "High Priority" },
  { value: "medium", label: "Medium Priority" },
  { value: "low", label: "Low Priority" },
];

export function ApplicationTrackerClient({
  initialApplications,
  allOpportunities,
  authenticated,
}: {
  initialApplications: ApplicationRecord[];
  allOpportunities: Opportunity[];
  authenticated: boolean;
}) {
  const router = useRouter();
  const { refreshSession } = useSession();

  const [applications, setApplications] =
    useState<ApplicationRecord[]>(initialApplications);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"deadline_soon" | "updated_desc">(
    "updated_desc"
  );

  const existingOppIds = new Set(applications.map((a) => a.opportunityId));
  const addableOpportunities = allOpportunities.filter(
    (o) => !existingOppIds.has(o.id)
  );
  const [selectedAddOppId, setSelectedAddOppId] = useState(
    () =>
      allOpportunities.find(
        (o) => !initialApplications.some((a) => a.opportunityId === o.id)
      )?.id ?? ""
  );
  const effectiveAddOppId = addableOpportunities.some(
    (o) => o.id === selectedAddOppId
  )
    ? selectedAddOppId
    : (addableOpportunities[0]?.id ?? "");
  const [addingApp, setAddingApp] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState<Record<string, string>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialApplications.map((a) => [a.id, a.personalNotes]))
  );
  const [externalRefDraft, setExternalRefDraft] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      initialApplications.map((a) => [a.id, a.referenceId ?? ""])
    )
  );
  const [taskConsentByApp, setTaskConsentByApp] = useState<
    Record<string, boolean>
  >(() =>
    Object.fromEntries(
      initialApplications.map((a) => [a.id, (a.documents?.length ?? 0) > 0])
    )
  );
  const [trackerError, setTrackerError] = useState<string>("");
  const [savingAppId, setSavingAppId] = useState<string | null>(null);
  const [savedAppNotice, setSavedAppNotice] = useState<string | null>(null);
  const [expandedTimelineId, setExpandedTimelineId] = useState<string | null>(
    null
  );
  const [uploadingTaskId, setUploadingTaskId] = useState<string | null>(null);
  const [deleteConfirmApp, setDeleteConfirmApp] =
    useState<ApplicationRecord | null>(null);
  const [deletingApp, setDeletingApp] = useState(false);

  const visibleApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = applications.filter((app) => {
      if (filterStatus !== "all" && app.status !== filterStatus) {
        return false;
      }
      if (q) {
        const hay =
          `${app.opportunity.title} ${app.opportunity.organization} ${app.referenceId || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "deadline_soon") {
        if (
          a.opportunity.deadlineType === "rolling" &&
          b.opportunity.deadlineType !== "rolling"
        )
          return 1;
        if (
          b.opportunity.deadlineType === "rolling" &&
          a.opportunity.deadlineType !== "rolling"
        )
          return -1;
        return a.opportunity.deadline.localeCompare(b.opportunity.deadline);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return list;
  }, [applications, filterStatus, searchQuery, sortBy]);

  const handleAddApplication = async () => {
    if (!effectiveAddOppId) return;
    setAddingApp(true);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opportunityId: effectiveAddOppId,
          priority: "medium",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { application?: ApplicationRecord };
        if (data.application) {
          setApplications((prev) => [
            data.application!,
            ...prev.filter((a) => a.id !== data.application!.id),
          ]);
          setNotesDraft((prev) => ({
            ...prev,
            [data.application!.id]: data.application!.personalNotes,
          }));
        }
        await refreshSession();
        router.refresh();
      }
    } finally {
      setAddingApp(false);
    }
  };

  const handlePatchApplication = async (
    appId: string,
    patch: Partial<{
      status: ApplicationStatus;
      priority: ApplicationPriority;
      targetSubmissionDate: string | null;
      personalNotes: string;
      outcomeNotes: string;
      referenceId: string | null;
    }>
  ) => {
    setSavingAppId(appId);
    setSavedAppNotice(null);
    setTrackerError("");
    try {
      const res = await fetch(`/api/applications/${encodeURIComponent(appId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { application?: ApplicationRecord };
        if (data.application) {
          setApplications((prev) =>
            prev.map((a) => (a.id === appId ? data.application! : a))
          );
          setSavedAppNotice(appId);
          window.dispatchEvent(new Event("nayora:activity-updated"));
          router.refresh();
        }
      }
    } finally {
      setSavingAppId(null);
    }
  };

  const handleConfirmExternalSubmission = async (appId: string) => {
    setSavingAppId(appId);
    setTrackerError("");
    setSavedAppNotice(null);
    try {
      const refVal = (externalRefDraft[appId] ?? "").trim() || null;
      const res = await fetch(
        `/api/applications/${encodeURIComponent(appId)}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            action: "confirm_external_submission",
            referenceId: refVal,
            notes: "Confirmed submission on external portal from Application Tracker.",
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        application?: ApplicationRecord;
      };
      if (!res.ok || !data.application) {
        setTrackerError(data.error || "Could not confirm external submission.");
        return;
      }
      setApplications((prev) =>
        prev.map((a) => (a.id === appId ? data.application! : a))
      );
      setSavedAppNotice(appId);
      window.dispatchEvent(new Event("nayora:activity-updated"));
      router.refresh();
    } finally {
      setSavingAppId(null);
    }
  };

  const handleToggleTask = async (
    appId: string,
    taskId: string,
    isCompleted: boolean
  ) => {
    const res = await fetch(
      `/api/applications/${encodeURIComponent(appId)}/tasks`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, isCompleted }),
      }
    );
    if (res.ok) {
      setApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                tasks: a.tasks.map((t) =>
                  t.id === taskId ? { ...t, isCompleted } : t
                ),
              }
            : a
        )
      );
    }
  };

  const handleTaskFileAttach = async (
    app: ApplicationRecord,
    taskId: string,
    taskTitle: string,
    file: File
  ) => {
    setTrackerError("");
    if (!taskConsentByApp[app.id]) {
      setTrackerError(
        `Please tick the privacy consent box inside "${app.opportunity.title}" checklist before attaching documents.`
      );
      return;
    }
    setUploadingTaskId(taskId);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("applicationId", app.id);
      fd.append("opportunityId", app.opportunityId);
      fd.append("taskId", taskId);
      fd.append("docTypeKey", `task_${taskId}`);
      fd.append("label", taskTitle);
      fd.append("consentGiven", "true");

      const res = await fetch("/api/documents", {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          document?: ApplicationDocumentRecord;
        };
        if (data.document) {
          setApplications((prev) =>
            prev.map((a) =>
              a.id === app.id
                ? {
                    ...a,
                    documents: [data.document!, ...(a.documents ?? [])],
                    tasks: a.tasks.map((t) =>
                      t.id === taskId
                        ? {
                            ...t,
                            isCompleted: true,
                            linkedDocumentId: data.document!.id,
                          }
                        : t
                    ),
                  }
                : a
            )
          );
          window.dispatchEvent(new Event("nayora:activity-updated"));
          router.refresh();
        }
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setTrackerError(d.error || "Failed to upload checklist attachment.");
      }
    } finally {
      setUploadingTaskId(null);
    }
  };

  const handleAddTask = async (appId: string) => {
    const title = (newTaskTitle[appId] ?? "").trim();
    if (!title) return;
    const res = await fetch(
      `/api/applications/${encodeURIComponent(appId)}/tasks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, category: "document" }),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        task?: ApplicationRecord["tasks"][number];
      };
      if (data.task) {
        setApplications((prev) =>
          prev.map((a) =>
            a.id === appId ? { ...a, tasks: [...a.tasks, data.task!] } : a
          )
        );
        setNewTaskTitle((prev) => ({ ...prev, [appId]: "" }));
      }
    }
  };

  const handleDeleteTask = async (appId: string, taskId: string) => {
    const res = await fetch(
      `/api/applications/${encodeURIComponent(
        appId
      )}/tasks?taskId=${encodeURIComponent(taskId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? { ...a, tasks: a.tasks.filter((t) => t.id !== taskId) }
            : a
        )
      );
    }
  };

  const confirmDeleteApplication = async () => {
    if (!deleteConfirmApp) return;
    setDeletingApp(true);
    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(deleteConfirmApp.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setApplications((prev) =>
          prev.filter((a) => a.id !== deleteConfirmApp.id)
        );
        setDeleteConfirmApp(null);
        await refreshSession();
        router.refresh();
      }
    } finally {
      setDeletingApp(false);
    }
  };

  if (!authenticated) {
    return (
      <div className="mt-8 nayora-panel rounded-2xl p-10 text-center">
        <ClipboardCheck className="mx-auto h-8 w-8 text-[var(--ny-accent-text)]" />
        <h2 className="mt-4 font-display text-xl font-bold text-[var(--ny-text)]">
          Sign in to manage private applications
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ny-text-muted)]">
          Application statuses, target dates, document checklists, and uploaded
          files are stored securely per student account.
        </p>
        <div className="mt-6 flex justify-center">
          <DemoSessionButton />
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Control Bar */}
      {trackerError && (
        <div className="flex items-start gap-2 rounded-2xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3.5 text-xs text-[var(--ny-danger-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{trackerError}</span>
        </div>
      )}
      <div className="nayora-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tracked applications or Reference ID..."
                aria-label="Search applications"
                className="nayora-input w-full rounded-xl py-2 pr-3 pl-9 text-xs"
              />
            </div>

            <select
              aria-label="Filter by application status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="nayora-input rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Statuses ({applications.length})</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort applications"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "deadline_soon" | "updated_desc")
              }
              className="nayora-input rounded-xl px-3 py-2 text-xs"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="deadline_soon">Nearest Deadline</option>
            </select>
          </div>

          {addableOpportunities.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select opportunity to add to tracker"
                value={effectiveAddOppId}
                onChange={(e) => setSelectedAddOppId(e.target.value)}
                className="nayora-input max-w-xs rounded-xl px-3 py-2 text-xs"
              >
                {addableOpportunities.map((opp) => (
                  <option key={opp.id} value={opp.id}>
                    {opp.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddApplication}
                disabled={addingApp}
                className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs disabled:opacity-60"
              >
                {addingApp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Add Application</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Application List */}
      {visibleApps.length === 0 ? (
        <div className="nayora-panel rounded-2xl p-10 text-center">
          <p className="font-display text-lg font-bold text-[var(--ny-text)]">
            No applications match the current view
          </p>
          <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
            Explore Discover Opportunities and click &ldquo;Apply Now&rdquo; to
            start a guided application workflow.
          </p>
          <Link
            href="/opportunities"
            className="nayora-btn-primary mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
          >
            <span>Explore Opportunities</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleApps.map((app) => {
            const doneCount = app.tasks.filter((t) => t.isCompleted).length;
            const totalCount = app.tasks.length;
            const pct =
              totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

            const attachedDocs = app.documents ?? [];
            const attachedKeys = new Set(attachedDocs.map((d) => d.docTypeKey));
            const mandatoryMissingCount = (
              app.opportunity.documentRequirements ?? []
            ).filter((r) => r.mandatory && !attachedKeys.has(r.docTypeKey)).length;

            const timelineEvents = app.timeline ?? [];
            const timelineOpen = expandedTimelineId === app.id;

            return (
              <article
                key={app.id}
                data-testid={`tracker-card-${app.opportunity.slug}`}
                className="nayora-panel rounded-2xl p-6"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--ny-border)] pb-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CategoryBadge category={app.opportunity.category} />
                      <DeadlineBadge
                        deadline={app.opportunity.deadline}
                        deadlineType={app.opportunity.deadlineType}
                      />
                      <ApplicationTypeBadge
                        applicationType={app.opportunity.applicationType}
                      />
                      {app.referenceId && (
                        <span className="rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-[var(--ny-gold-text)]">
                          Ref: {app.referenceId}
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/opportunities/${app.opportunity.slug}`}
                      className="mt-3 block font-display text-xl font-bold text-[var(--ny-text)] hover:text-[var(--ny-accent-text)]"
                    >
                      {app.opportunity.title}
                    </Link>
                    <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                      {app.opportunity.organization} ·{" "}
                      {app.opportunity.stipendOrAmountLabel}
                    </p>
                  </div>

                  {/* Primary Card Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/opportunities/${app.opportunity.slug}/apply`}
                      className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                    >
                      <span>
                        {app.status === "submitted"
                          ? "View Submission"
                          : "Continue Application"}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/opportunities/${app.opportunity.slug}`}
                      className="nayora-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium"
                    >
                      Details
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmApp(app)}
                      aria-label={`Delete application for ${app.opportunity.title}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--ny-text-muted)] hover:border-[var(--ny-danger-border)] hover:text-[var(--ny-danger-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* Progress & Missing Docs Alert */}
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ny-text)]">
                        Checklist Readiness ({doneCount} of {totalCount} items)
                      </span>
                      <span className="font-mono-code font-bold text-[var(--ny-accent-text)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--ny-surface-alt)]">
                      <div
                        className="h-full rounded-full bg-[var(--ny-accent)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-2.5 text-xs">
                    <span className="flex items-center gap-2 text-[var(--ny-text-secondary)]">
                      <FileText className="h-4 w-4 text-[var(--ny-gold-text)]" />
                      <span>
                        {attachedDocs.length} uploaded file(s) ·{" "}
                        {mandatoryMissingCount > 0 ? (
                          <strong className="text-[var(--ny-gold-text)]">
                            {mandatoryMissingCount} mandatory doc(s) missing
                          </strong>
                        ) : (
                          <strong className="text-[var(--ny-accent-text)]">
                            All mandatory docs uploaded
                          </strong>
                        )}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Metadata Controls */}
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor={`status-${app.id}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
                    >
                      Application Status
                    </label>
                    <select
                      id={`status-${app.id}`}
                      value={app.status}
                      onChange={(e) =>
                        handlePatchApplication(app.id, {
                          status: e.target.value as ApplicationStatus,
                        })
                      }
                      className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`priority-${app.id}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
                    >
                      Priority
                    </label>
                    <select
                      id={`priority-${app.id}`}
                      value={app.priority}
                      onChange={(e) =>
                        handlePatchApplication(app.id, {
                          priority: e.target.value as ApplicationPriority,
                        })
                      }
                      className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      {PRIORITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`target-${app.id}`}
                      className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
                    >
                      <Calendar className="h-3 w-3" />
                      <span>Target Submit Date</span>
                    </label>
                    <input
                      id={`target-${app.id}`}
                      type="date"
                      value={app.targetSubmissionDate ?? ""}
                      onChange={(e) =>
                        handlePatchApplication(app.id, {
                          targetSubmissionDate: e.target.value || null,
                        })
                      }
                      className="nayora-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Checklist & Direct File Attachment per Task */}
                <div className="mt-5 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
                    <span>Checklist & Linked Document Uploads</span>
                    {app.submittedAt && (
                      <span className="font-mono-code text-[11px] text-[var(--ny-accent-text)]">
                        Submitted {app.submittedAt.slice(0, 10)}
                      </span>
                    )}
                  </div>

                  <label className="mt-2.5 flex items-center gap-2 text-[11px] text-[var(--ny-text-secondary)]">
                    <input
                      type="checkbox"
                      checked={Boolean(taskConsentByApp[app.id])}
                      onChange={(e) =>
                        setTaskConsentByApp((prev) => ({
                          ...prev,
                          [app.id]: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--ny-accent)]"
                    />
                    <span>
                      I confirm checklist files belong to me and consent to
                      private encrypted Document Vault storage.
                    </span>
                  </label>

                  <div className="mt-3 space-y-2">
                    {app.tasks.map((task) => {
                      const linkedDoc = task.linkedDocumentId
                        ? attachedDocs.find(
                            (d) => d.id === task.linkedDocumentId
                          )
                        : null;
                      return (
                        <div
                          key={task.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface)] px-3 py-2 text-xs"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={task.isCompleted}
                              onChange={(e) =>
                                handleToggleTask(
                                  app.id,
                                  task.id,
                                  e.target.checked
                                )
                              }
                              className="h-4 w-4 shrink-0 accent-[var(--ny-accent)]"
                            />
                            <span
                              className={`truncate ${
                                task.isCompleted
                                  ? "text-[var(--ny-text-muted)] line-through"
                                  : "text-[var(--ny-text)]"
                              }`}
                            >
                              {task.title}
                            </span>
                          </label>

                          <div className="flex items-center gap-2 shrink-0">
                            {linkedDoc ? (
                              <a
                                href={
                                  linkedDoc.signedUrl ||
                                  `/api/documents/${encodeURIComponent(
                                    linkedDoc.id
                                  )}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2 py-0.5 text-[11px] text-[var(--ny-accent-text)] hover:underline"
                              >
                                <FileText className="h-3 w-3" />
                                <span className="max-w-[110px] truncate">
                                  {linkedDoc.fileName}
                                </span>
                              </a>
                            ) : (
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2 py-0.5 text-[11px] text-[var(--ny-text-secondary)] hover:border-[var(--ny-accent-border)] hover:text-[var(--ny-accent-text)]">
                                {uploadingTaskId === task.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Upload className="h-3 w-3" />
                                )}
                                <span>Attach Doc</span>
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      handleTaskFileAttach(
                                        app,
                                        task.id,
                                        task.title,
                                        file
                                      );
                                    }
                                  }}
                                />
                              </label>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteTask(app.id, task.id)}
                              aria-label={`Remove task ${task.title}`}
                              className="p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Custom Task */}
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newTaskTitle[app.id] ?? ""}
                      onChange={(e) =>
                        setNewTaskTitle((prev) => ({
                          ...prev,
                          [app.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTask(app.id);
                        }
                      }}
                      placeholder="Add custom checklist task..."
                      className="nayora-input flex-1 rounded-xl px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddTask(app.id)}
                      className="nayora-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                {/* External Official Portal Confirmation Bar */}
                {app.opportunity.applicationType === "external_portal" &&
                  (app.status === "ready_to_apply" ||
                    app.status === "preparing" ||
                    app.status === "saved") && (
                    <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)]/50 p-3.5 text-xs">
                      <a
                        href={app.opportunity.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Official Portal</span>
                      </a>
                      <input
                        type="text"
                        value={externalRefDraft[app.id] ?? ""}
                        onChange={(e) =>
                          setExternalRefDraft((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional official ack / reference ID..."
                        className="nayora-input min-w-[200px] flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleConfirmExternalSubmission(app.id)}
                        disabled={savingAppId === app.id}
                        className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Confirm Portal Submission</span>
                      </button>
                    </div>
                  )}

                {/* Personal Notes + Expandable Timeline */}
                <div className="mt-4 grid gap-4 md:grid-cols-12">
                  <div className="md:col-span-8">
                    <label
                      htmlFor={`notes-${app.id}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
                    >
                      Preparation Notes & Outcome Remarks
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={`notes-${app.id}`}
                        type="text"
                        value={notesDraft[app.id] ?? ""}
                        onChange={(e) =>
                          setNotesDraft((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        placeholder="Track referee follow-up, portal logins (never passwords!), or interview slots..."
                        className="nayora-input flex-1 rounded-xl px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handlePatchApplication(app.id, {
                            personalNotes: notesDraft[app.id] ?? "",
                          })
                        }
                        disabled={savingAppId === app.id}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-accent-text)] hover:opacity-90"
                      >
                        {savingAppId === app.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : savedAppNotice === app.id ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : null}
                        <span>
                          {savedAppNotice === app.id ? "Saved" : "Save Note"}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-end md:col-span-4 md:justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTimelineId(timelineOpen ? null : app.id)
                      }
                      className="nayora-btn-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium md:w-auto"
                    >
                      <History className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
                      <span>Activity Timeline ({timelineEvents.length})</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          timelineOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {timelineOpen && (
                  <div className="mt-4 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                      <span>Application Activity History</span>
                    </h4>
                    {timelineEvents.length === 0 ? (
                      <p className="mt-2 text-xs text-[var(--ny-text-muted)]">
                        Created on {app.createdAt.slice(0, 10)}.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-2 text-xs">
                        {timelineEvents.map((ev) => (
                          <li
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-[var(--ny-accent)] pl-3 py-0.5"
                          >
                            <span className="text-[var(--ny-text)]">
                              {ev.description}
                            </span>
                            <span className="font-mono-code text-[11px] text-[var(--ny-text-muted)]">
                              {ev.createdAt.slice(0, 16).replace("T", " ")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Confirmation Dialog for Deleting Application */}
      {deleteConfirmApp && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202A32]/50 p-4"
        >
          <div className="nayora-modal-enter w-full max-w-md rounded-2xl border border-[var(--ny-danger-border)] bg-[var(--ny-surface-solid)] p-6 shadow-[0_18px_44px_rgba(32,42,50,0.16)]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ny-text)]">
                  Delete Tracked Application?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
                  This removes checklist tasks and draft responses for{" "}
                  <strong>{deleteConfirmApp.opportunity.title}</strong>.
                  Uploaded vault documents stay safely inside your Document
                  Vault unless deleted separately.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteConfirmApp(null)}
                disabled={deletingApp}
                className="nayora-btn-secondary rounded-xl px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteApplication}
                disabled={deletingApp}
                data-testid="confirm-delete-app-button"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--ny-danger-text)] hover:opacity-90"
              >
                {deletingApp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Yes, Delete Application</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

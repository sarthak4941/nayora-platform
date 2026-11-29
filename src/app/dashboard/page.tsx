import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FolderLock,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  CATEGORY_LABELS,
  EDUCATION_LEVEL_LABELS,
} from "@/lib/eligibility";
import { getOpportunityLifecycleStatus } from "@/lib/india-data";
import {
  evaluateAllOpportunitiesForProfile,
  getProfileByUserId,
  listApplications,
  listInAppNotifications,
  listRecentlyViewed,
  listSavedOpportunities,
  listUserDocuments,
} from "@/lib/repository";
import {
  CategoryBadge,
  DeadlineBadge,
  EligibilityBadge,
} from "@/components/StatusBadges";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/auth?next=/dashboard");
  }

  const profile = getProfileByUserId(user.id);
  const evaluated = evaluateAllOpportunitiesForProfile(profile);
  const saved = listSavedOpportunities(user.id);
  const applications = listApplications(user.id);
  const vaultDocs = listUserDocuments(user.id);
  const recentlyViewed = listRecentlyViewed(user.id, 4);
  const notifications = listInAppNotifications(user.id);

  // Honest Profile Completion Calculation across concrete profile fields
  const completionChecks = [
    Boolean(profile?.fullName),
    Boolean(profile?.educationLevel),
    Boolean(profile?.institution),
    Boolean(profile?.fieldOfStudy),
    Boolean(profile?.stateRegion),
    profile?.gpaRaw !== null && profile?.gpaRaw !== undefined,
    Boolean(profile?.cityTier),
    (profile?.skills?.length ?? 0) > 0,
    profile?.annualFamilyIncomeInr !== null &&
      profile?.annualFamilyIncomeInr !== undefined,
  ];
  const profileCompletionPct = Math.round(
    (completionChecks.filter(Boolean).length / completionChecks.length) * 100
  );

  const eligibleOpps = evaluated.filter(
    (e) => e.evaluation.status === "eligible"
  );
  const needsInfoOpps = evaluated.filter(
    (e) => e.evaluation.status === "needs_more_info"
  );

  const recommended = [...evaluated]
    .sort((a, b) => {
      const w = { eligible: 3, needs_more_info: 2, not_eligible: 1 };
      const diff = w[b.evaluation.status] - w[a.evaluation.status];
      if (diff !== 0) return diff;
      return b.evaluation.matchScore - a.evaluation.matchScore;
    })
    .slice(0, 4);

  const recentlyAdded = [...evaluated]
    .sort((a, b) =>
      (b.opportunity.publishedAt || "").localeCompare(
        a.opportunity.publishedAt || ""
      )
    )
    .slice(0, 3);

  const closingSoon = evaluated
    .filter(
      ({ opportunity }) =>
        getOpportunityLifecycleStatus(opportunity) === "closing_soon"
    )
    .sort((a, b) =>
      a.opportunity.deadline.localeCompare(b.opportunity.deadline)
    )
    .slice(0, 4);

  const allTasks = applications.flatMap((a) => a.tasks);
  const completedTasks = allTasks.filter((t) => t.isCompleted).length;
  const checklistPct =
    allTasks.length > 0
      ? Math.round((completedTasks / allTasks.length) * 100)
      : 0;

  const upcomingAppDeadlines = [...applications]
    .filter(
      (a) =>
        a.opportunity.deadlineType === "fixed" &&
        a.status !== "submitted" &&
        a.status !== "withdrawn"
    )
    .sort((a, b) =>
      a.opportunity.deadline.localeCompare(b.opportunity.deadline)
    )
    .slice(0, 4);

  // Recommended Next Actions linked straight to live platform routes
  const nextActions: Array<{
    title: string;
    detail: string;
    href: string;
    cta: string;
  }> = [];

  if (profileCompletionPct < 100) {
    nextActions.push({
      title: `Complete Student Profile (${profileCompletionPct}%)`,
      detail: `Unlock stricter ${needsInfoOpps.length} "Needs More Info" verdicts by adding missing fields.`,
      href: "/profile",
      cta: "Update Profile",
    });
  }
  if (vaultDocs.length === 0) {
    nextActions.push({
      title: "Upload Your Marksheet or Resume to Vault",
      detail:
        "Keep 1–2 core PDF/PNG files ready to attach smoothly in any Apply Now step.",
      href: "/profile",
      cta: "Open Document Vault",
    });
  }
  if (applications.length > 0 && completedTasks < allTasks.length) {
    nextActions.push({
      title: `Finish Remaining Checklist Tasks (${completedTasks}/${allTasks.length})`,
      detail:
        "Complete pending document checks and continue your guided applications.",
      href: "/applications",
      cta: "Go to Tracker",
    });
  } else if (saved.length > 0) {
    nextActions.push({
      title: `Convert ${saved.length} Saved Opportunity into an Application`,
      detail:
        "Pick your top shortlisted scholarship or internship and start Step 1.",
      href: "/saved",
      cta: "Review Saved",
    });
  } else {
    nextActions.push({
      title: "Explore Opportunities Tailored to Your Pathway",
      detail:
        "Filter Scholarships, Internships, Fellowships, and Government Schemes.",
      href: "/opportunities",
      cta: "Open Discover",
    });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Welcome Banner + Profile Progress */}
      <section className="nayora-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
              Student Command Center
            </span>
            <h1 className="mt-2 font-display text-2xl font-bold text-[var(--ny-text)] sm:text-3xl">
              Welcome back, {profile?.fullName || user.displayName}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ny-text-secondary)]">
              {profile?.educationLevel
                ? `${EDUCATION_LEVEL_LABELS[profile.educationLevel].split(" (")[0]} · ${profile.fieldOfStudy || "Course"} · ${profile.stateRegion || profile.country}`
                : "Complete your India-first profile to calibrate eligibility across all opportunities."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/opportunities"
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm"
            >
              <Compass className="h-4 w-4" />
              <span>Discover Opportunities</span>
            </Link>
            <Link
              href="/copilot"
              className="nayora-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold sm:text-sm"
            >
              <Sparkles className="h-4 w-4 text-[var(--ny-gold-text)]" />
              <span>Ask NAYORA AI Copilot</span>
            </Link>
          </div>
        </div>

        {/* Real Progress Metrics */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ny-text-muted)]">
              <span>Profile Completion</span>
              <UserCheck className="h-4 w-4 text-[var(--ny-accent-text)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--ny-text)]">
              {profileCompletionPct}%
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--ny-surface-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--ny-accent)]"
                style={{ width: `${profileCompletionPct}%` }}
              />
            </div>
          </div>

          <Link
            href="/opportunities?eligibility=eligible"
            className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 transition-colors hover:border-[var(--ny-accent-border)]"
          >
            <div className="flex items-center justify-between text-xs text-[var(--ny-text-muted)]">
              <span>Verified Eligible</span>
              <CheckCircle2 className="h-4 w-4 text-[var(--ny-accent-text)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--ny-accent-text)]">
              {eligibleOpps.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
              +{needsInfoOpps.length} need extra profile info
            </p>
          </Link>

          <Link
            href="/saved"
            className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 transition-colors hover:border-[var(--ny-gold-border)]"
          >
            <div className="flex items-center justify-between text-xs text-[var(--ny-text-muted)]">
              <span>Saved Shortlist</span>
              <Bookmark className="h-4 w-4 text-[var(--ny-gold-text)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--ny-gold-text)]">
              {saved.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
              {vaultDocs.length} doc(s) stored in Vault
            </p>
          </Link>

          <Link
            href="/applications"
            className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 transition-colors hover:border-[var(--ny-accent-border)]"
          >
            <div className="flex items-center justify-between text-xs text-[var(--ny-text-muted)]">
              <span>Active Applications</span>
              <ClipboardCheck className="h-4 w-4 text-[var(--ny-accent-text)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--ny-text)]">
              {applications.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
              Checklist readiness: {checklistPct}% ({completedTasks}/{allTasks.length})
            </p>
          </Link>
        </div>
      </section>

      {/* Alerts + Recommended Next Actions Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="nayora-panel min-w-0 rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
            Recommended Next Actions
          </h2>
          <div className="mt-4 space-y-3">
            {nextActions.map((act) => (
              <div
                key={act.title}
                className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4"
              >
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-semibold text-[var(--ny-text)] break-words">
                    {act.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ny-text-muted)] break-words">
                    {act.detail}
                  </p>
                </div>
                <Link
                  href={act.href}
                  className="nayora-btn-primary shrink-0 rounded-xl px-3.5 py-2 text-xs"
                >
                  {act.cta}
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section className="nayora-panel min-w-0 rounded-2xl p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--ny-text)]">
              <Bell className="h-4 w-4 shrink-0 text-[var(--ny-gold-text)]" />
              <span>Upcoming Deadlines & Alerts</span>
            </h2>
            <Link
              href="/preferences"
              className="shrink-0 text-xs font-medium text-[var(--ny-accent-text)] hover:underline"
            >
              Preferences
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {upcomingAppDeadlines.length === 0 && notifications.length === 0 ? (
              <p className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-muted)]">
                No urgent tracked deadlines. Check Closing Soon opportunities below.
              </p>
            ) : (
              upcomingAppDeadlines.map((app) => (
                <Link
                  key={app.id}
                  href={`/opportunities/${app.opportunity.slug}/apply`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3 text-xs hover:border-[var(--ny-accent-border)]"
                >
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-semibold text-[var(--ny-text)]">
                      {app.opportunity.title}
                    </p>
                    <p className="text-[var(--ny-text-muted)]">
                      Status: {app.status.replace(/_/g, " ")}
                    </p>
                  </div>
                  <DeadlineBadge
                    deadline={app.opportunity.deadline}
                    deadlineType={app.opportunity.deadlineType}
                  />
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Recommended For You + Closing Soon + Recently Added */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Recommended Opportunities For You
            </h2>
            <p className="text-xs text-[var(--ny-text-muted)]">
              Ranked deterministically from your saved education track, marks,
              state, and rules.
            </p>
          </div>
          <Link
            href="/opportunities"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
          >
            <span>See all matches</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {recommended.map(({ opportunity, evaluation }) => (
            <Link
              key={opportunity.id}
              href={`/opportunities/${opportunity.slug}`}
              className="nayora-panel nayora-panel-hover block rounded-2xl p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CategoryBadge category={opportunity.category} />
                  <DeadlineBadge
                    deadline={opportunity.deadline}
                    deadlineType={opportunity.deadlineType}
                  />
                </div>
                <EligibilityBadge status={evaluation.status} compact />
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-[var(--ny-text)]">
                {opportunity.title}
              </h3>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                {opportunity.organization} · {opportunity.stipendOrAmountLabel}
              </p>
              <p className="mt-2 line-clamp-2 text-xs text-[var(--ny-text-secondary)]">
                {evaluation.summaryHeadline}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Closing Soon & Recently Added Split */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="nayora-panel min-w-0 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--ny-text)]">
              <Clock className="h-4 w-4 shrink-0 text-[var(--ny-gold-text)]" />
              <span>Closing Soon (14 Days or Less)</span>
            </h2>
            <Link
              href="/opportunities?deadline=14_days"
              className="shrink-0 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              Filter all
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {closingSoon.map(({ opportunity, evaluation }) => (
              <Link
                key={opportunity.id}
                href={`/opportunities/${opportunity.slug}`}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5 text-xs hover:border-[var(--ny-gold-border)]"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-semibold text-[var(--ny-text)]">
                    {opportunity.title}
                  </p>
                  <p className="mt-0.5 truncate text-[var(--ny-text-muted)]">
                    {CATEGORY_LABELS[opportunity.category]} ·{" "}
                    {opportunity.stipendOrAmountLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <DeadlineBadge
                    deadline={opportunity.deadline}
                    deadlineType={opportunity.deadlineType}
                  />
                  <EligibilityBadge status={evaluation.status} compact />
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="nayora-panel min-w-0 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--ny-text)]">
              <Sparkles className="h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
              <span>Recently Added Pathways</span>
            </h2>
            <Link
              href="/opportunities?sort=recent"
              className="shrink-0 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              View newest
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {recentlyAdded.map(({ opportunity, evaluation }) => (
              <Link
                key={opportunity.id}
                href={`/opportunities/${opportunity.slug}`}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5 text-xs hover:border-[var(--ny-accent-border)]"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-semibold text-[var(--ny-text)]">
                    {opportunity.title}
                  </p>
                  <p className="mt-0.5 text-[var(--ny-text-muted)]">
                    Added {opportunity.publishedAt} ·{" "}
                    {CATEGORY_LABELS[opportunity.category]}
                  </p>
                </div>
                <EligibilityBadge status={evaluation.status} compact />
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Recently Viewed + Document Vault Quick Footer */}
      {recentlyViewed.length > 0 && (
        <section className="nayora-panel rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Recently Viewed Opportunities
            </h2>
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ny-accent-text)] hover:underline"
            >
              <FolderLock className="h-3.5 w-3.5" />
              <span>Document Vault ({vaultDocs.length})</span>
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyViewed.map(({ opportunity, viewedAt }) => (
              <Link
                key={opportunity.id}
                href={`/opportunities/${opportunity.slug}`}
                className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5 text-xs hover:border-[var(--ny-accent-border)]"
              >
                <CategoryBadge category={opportunity.category} />
                <p className="mt-2 line-clamp-2 font-semibold text-[var(--ny-text)]">
                  {opportunity.title}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
                  Viewed {viewedAt.slice(0, 10)}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

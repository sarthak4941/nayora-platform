import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  HelpCircle,
  IndianRupee,
  MapPin,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { matchDocumentsForOpportunity } from "@/lib/document-matcher";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  LIFECYCLE_STATUS_LABELS,
  getOpportunityLifecycleStatus,
} from "@/lib/india-data";
import {
  getOpportunityBySlugOrId,
  getProfileByUserId,
  listApplications,
  listSavedOpportunities,
  listUserDocuments,
  recordRecentlyViewed,
} from "@/lib/repository";
import { ReportIssueButton } from "@/components/ReportIssueButton";
import {
  ApplicationTypeBadge,
  CategoryBadge,
  DeadlineBadge,
  DemoDataBadge,
  EligibilityBadge,
} from "@/components/StatusBadges";
import { OpportunityActions } from "@/components/OpportunityActions";

export const dynamic = "force-dynamic";

export default async function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const opportunity = getOpportunityBySlugOrId(slug);
  if (!opportunity) {
    notFound();
  }

  const user = await getSessionUser();
  if (user) {
    recordRecentlyViewed(user.id, opportunity.id);
  }

  const profile = user ? getProfileByUserId(user.id) : null;
  const evaluation = evaluateEligibility(profile, opportunity);

  const isSaved = user
    ? listSavedOpportunities(user.id).some(
        (s) => s.opportunityId === opportunity.id
      )
    : false;
  const app = user
    ? listApplications(user.id).find(
        (a) => a.opportunityId === opportunity.id
      ) ?? null
    : null;

  const lifecycleStatus = getOpportunityLifecycleStatus(opportunity);
  const completedTasks = app
    ? app.tasks.filter((t) => t.isCompleted).length
    : 0;
  const totalTasks = app
    ? app.tasks.length
    : opportunity.requiredDocuments.length;
  const vaultDocs = user ? listUserDocuments(user.id) : [];
  const docMatchReport = matchDocumentsForOpportunity(opportunity, vaultDocs);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-xs text-[var(--ny-text-muted)]"
      >
        <Link href="/" className="hover:text-[var(--ny-accent-text)]">
          Home
        </Link>
        <span>/</span>
        <Link
          href="/opportunities"
          className="hover:text-[var(--ny-accent-text)]"
        >
          Opportunities
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-[var(--ny-text)]">
          {opportunity.title}
        </span>
      </nav>

      <Link
        href="/opportunities"
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ny-text-muted)] hover:text-[var(--ny-accent-text)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Opportunity Discovery</span>
      </Link>

      {/* Top Header Card */}
      <div className="mt-4 nayora-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge category={opportunity.category} />
            <DemoDataBadge status={opportunity.verificationStatus} />
            <ApplicationTypeBadge applicationType={opportunity.applicationType} />
            <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2.5 py-0.5 font-mono-code text-[10px] uppercase tracking-wider text-[var(--ny-text-secondary)]">
              {LIFECYCLE_STATUS_LABELS[lifecycleStatus]}
            </span>
            <DeadlineBadge
              deadline={opportunity.deadline}
              deadlineType={opportunity.deadlineType}
            />
          </div>
          <EligibilityBadge status={evaluation.status} />
        </div>

        <h1 className="mt-4 font-display text-2xl font-bold text-[var(--ny-text)] sm:text-3xl">
          {opportunity.title}
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[var(--ny-text-muted)]">
          {opportunity.organization} ·{" "}
          <span className="inline-flex items-center gap-1 text-[var(--ny-text-secondary)]">
            <MapPin className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
            {opportunity.locationLabel} (Mode:{" "}
            <strong className="uppercase">{opportunity.locationMode}</strong>)
          </span>
        </p>

        <p className="mt-5 text-sm leading-relaxed text-[var(--ny-text-secondary)] sm:text-base">
          {opportunity.description}
        </p>

        {/* Skills Required */}
        {opportunity.skillsRequired && opportunity.skillsRequired.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
              Skills / Readiness:
            </span>
            {opportunity.skillsRequired.map((skill) => (
              <span
                key={skill}
                className="rounded-full border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-2.5 py-0.5 text-xs text-[var(--ny-text-secondary)]"
              >
                {skill}
              </span>
            ))}
          </div>
        )}

        {/* Who Can Apply Callout */}
        <div className="mt-5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
            <Users className="h-4 w-4" />
            <span>Who Can Apply</span>
          </div>
          <p className="mt-1.5 text-sm text-[var(--ny-text)]">
            {opportunity.whoCanApply}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ny-border)] pt-5">
          <OpportunityActions
            opportunityId={opportunity.id}
            opportunitySlug={opportunity.slug}
            initialSaved={isSaved}
            initialApplicationId={app?.id ?? null}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/compare?ids=${encodeURIComponent(opportunity.id)}`}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <Scale className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
              <span>Compare</span>
            </Link>
            <Link
              href={`/copilot?opportunity=${encodeURIComponent(opportunity.slug)}`}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--ny-accent-text)] hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask NAYORA AI Copilot</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left Column */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          {/* Structured Scannable Criteria Overview */}
          <section className="nayora-panel rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Key Eligibility & Schedule Specifications
            </h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Education Requirements
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--ny-text)]">
                  {opportunity.educationRequirementText}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Academic Criteria
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--ny-text)]">
                  {opportunity.academicCriteriaText}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Age Criteria
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--ny-text)]">
                  {opportunity.ageCriteriaText}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Income Criteria
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--ny-text)]">
                  {opportunity.incomeCriteriaText}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Location & Work Mode
                </dt>
                <dd className="mt-1 text-xs leading-relaxed text-[var(--ny-text)]">
                  {opportunity.locationRestrictionsText} (
                  <span className="uppercase">{opportunity.locationMode}</span>)
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
                <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                  <Calendar className="h-3 w-3" />
                  Opening & Closing Dates
                </dt>
                <dd className="mt-1 font-mono-code text-xs text-[var(--ny-gold-text)]">
                  Opens: {opportunity.applicationStartDate} · Closes:{" "}
                  {opportunity.deadlineType === "rolling"
                    ? "Rolling Intake"
                    : opportunity.deadline}
                </dd>
              </div>
            </dl>
          </section>

          {/* Deterministic Eligibility Breakdown */}
          <section className="nayora-panel rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Explainable Eligibility Check</span>
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-[var(--ny-text)]">
                  {evaluation.summaryHeadline}
                </h2>
              </div>
              <EligibilityBadge status={evaluation.status} />
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
              {evaluation.plainExplanation}
            </p>

            {!profile && (
              <div className="mt-4 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-4 text-xs text-[var(--ny-text)]">
                <p>
                  Sign in or build your profile to check all{" "}
                  {evaluation.rules.length} eligibility criteria automatically.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Link
                    href="/onboarding"
                    className="nayora-btn-primary inline-block rounded-lg px-3.5 py-1.5 font-semibold"
                  >
                    Build Student Profile
                  </Link>
                  <Link
                    href={`/auth?next=${encodeURIComponent(
                      `/opportunities/${opportunity.slug}`
                    )}`}
                    className="nayora-btn-secondary inline-block rounded-lg px-3.5 py-1.5 font-semibold"
                  >
                    Sign In
                  </Link>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-3">
              {evaluation.rules.map((rule) => (
                <div
                  key={rule.ruleId}
                  className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {rule.status === "met" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                      ) : rule.status === "unmet" ? (
                        <XCircle className="h-4 w-4 shrink-0 text-[var(--ny-danger-text)]" />
                      ) : (
                        <HelpCircle className="h-4 w-4 shrink-0 text-[var(--ny-gold-text)]" />
                      )}
                      <span className="text-sm font-semibold text-[var(--ny-text)]">
                        {rule.label}
                      </span>
                      <span className="rounded bg-[var(--ny-surface-elevated)] px-1.5 py-0.5 font-mono-code text-[10px] uppercase text-[var(--ny-text-muted)]">
                        {rule.severity}
                      </span>
                    </div>

                    <span
                      className={`font-mono-code text-[11px] font-semibold uppercase ${
                        rule.status === "met"
                          ? "text-[var(--ny-accent-text)]"
                          : rule.status === "unmet"
                            ? "text-[var(--ny-danger-text)]"
                            : "text-[var(--ny-gold-text)]"
                      }`}
                    >
                      {rule.status.replaceAll("_", " ")}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
                    {rule.plainExplanation}
                  </p>

                  <div className="mt-3 grid gap-2 border-t border-[var(--ny-border)] pt-2.5 text-[11px] sm:grid-cols-2">
                    <div>
                      <span className="text-[var(--ny-text-muted)]">
                        Required:{" "}
                      </span>
                      <span className="font-medium text-[var(--ny-text-secondary)]">
                        {rule.expectedValueLabel}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--ny-text-muted)]">
                        Your Profile:{" "}
                      </span>
                      <span className="font-medium text-[var(--ny-text)]">
                        {rule.studentValueLabel}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {evaluation.missingProfileFields.length > 0 && profile && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-3 text-xs">
                <span className="text-[var(--ny-text)]">
                  Missing profile detail(s):{" "}
                  <strong>{evaluation.missingProfileFields.join(", ")}</strong>
                </span>
                <Link
                  href="/profile"
                  className="font-semibold text-[var(--ny-gold-text)] hover:underline"
                >
                  Update in Profile →
                </Link>
              </div>
            )}
          </section>

          {/* Application Process */}
          <section className="nayora-panel rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Step-by-Step Application Process
            </h2>
            <ol className="mt-4 space-y-3">
              {opportunity.applicationProcess.map((stepText, idx) => (
                <li
                  key={stepText}
                  className="flex items-start gap-3 text-sm text-[var(--ny-text-secondary)]"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--ny-accent-soft)] font-mono-code text-xs font-bold text-[var(--ny-accent-text)]">
                    {idx + 1}
                  </span>
                  <span>{stepText}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Plain-Language Terminology Glossary */}
          {opportunity.terminologyGlossary.length > 0 && (
            <section className="nayora-panel rounded-2xl p-6">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-gold-text)]">
                <BookOpen className="h-4 w-4" />
                <span>Plain-Language Terminology</span>
              </div>
              <div className="mt-4 space-y-3">
                {opportunity.terminologyGlossary.map((item) => (
                  <div
                    key={item.term}
                    className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5"
                  >
                    <div className="text-sm font-semibold text-[var(--ny-text)]">
                      {item.term}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
                      {item.plainMeaning}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          {/* Financial Benefits */}
          <section className="nayora-panel rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
                Financial Benefits & Support
              </h2>
              <IndianRupee className="h-4 w-4 text-[var(--ny-gold-text)]" />
            </div>
            <p className="mt-1 font-mono-code text-xs font-semibold text-[var(--ny-gold-text)]">
              {opportunity.stipendOrAmountLabel} (
              {opportunity.isPaid ? "Paid / Financial Aid" : "Fee-Free Cohort"})
            </p>
            <ul className="mt-4 space-y-2.5">
              {opportunity.benefits.map((b) => (
                <li
                  key={b}
                  className="flex items-start gap-2.5 text-sm text-[var(--ny-text-secondary)]"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Opportunity Document Readiness & Detailed Required Documents */}
          <section className="nayora-panel rounded-2xl p-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
              <ClipboardCheck className="h-4 w-4" />
              <span>Opportunity Document Readiness</span>
            </div>
            <p className="mt-2 text-xs text-[var(--ny-text-muted)]">
              {app
                ? `${completedTasks} of ${totalTasks} required preparation tasks completed in your Tracker.`
                : `${totalTasks} documents/items listed. Click Apply Now to upload files and track each requirement.`}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--ny-surface-alt)]">
              <div
                className="h-full rounded-full bg-[var(--ny-accent)] transition-all duration-300"
                style={{
                  width: `${
                    totalTasks > 0
                      ? Math.round((completedTasks / totalTasks) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-[var(--ny-gold-text)]" />
                <span>Required Documents</span>
              </div>
              {user && (
                <span className="text-[10px] font-medium normal-case text-[var(--ny-text-muted)]">
                  Vault Ready: {docMatchReport.availableCount}/
                  {docMatchReport.items.length}
                </span>
              )}
            </div>
            <ul className="mt-3 space-y-2.5">
              {docMatchReport.items.map((item) => {
                const statusBadgeClass =
                  item.status === "available"
                    ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                    : item.status === "needs_verification"
                      ? "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                      : "border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]";
                const statusLabel =
                  item.status === "available"
                    ? "Available in Vault"
                    : item.status === "needs_verification"
                      ? "Needs Verification"
                      : item.status === "expired"
                        ? "Expired"
                        : "Missing";
                return (
                  <li
                    key={item.requirementId}
                    className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-[var(--ny-text)]">
                        {item.label}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {user && (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}
                          >
                            {statusLabel}
                          </span>
                        )}
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            item.mandatory
                              ? "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                              : "border border-[var(--ny-border)] text-[var(--ny-text-muted)]"
                          }`}
                        >
                          {item.mandatory ? "Mandatory" : "Optional"}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
                      Formats: {item.acceptedFormats.join(", ").toUpperCase()} ·
                      Max {item.maxSizeMb} MB
                    </p>
                    {user && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--ny-text-secondary)]">
                        {item.reason}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {user &&
              (docMatchReport.missingCount > 0 ||
                docMatchReport.needsVerificationCount > 0 ||
                docMatchReport.expiredCount > 0) && (
                <Link
                  href="/profile#document-vault"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--ny-accent-text)] hover:underline"
                >
                  <span>Update or verify documents in your Document Vault</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}

            <Link
              href={`/opportunities/${opportunity.slug}/apply`}
              className="nayora-btn-primary mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm"
            >
              <span>
                {app ? "Continue Guided Application" : "Apply Now"}
              </span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </section>

          {/* Source & Official Link Transparency */}
          <section className="nayora-panel rounded-2xl p-6">
            <h2 className="font-display text-base font-bold text-[var(--ny-text)]">
              Official Link & Data Verification
            </h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">Data Status</dt>
                <dd className="font-semibold text-[var(--ny-gold-text)]">
                  {opportunity.verificationStatus === "verified_source"
                    ? "Verified Live Source"
                    : opportunity.verificationStatus === "expired"
                      ? "Expired"
                      : opportunity.verificationStatus === "unverified"
                        ? "Unverified"
                        : "Demonstration Record"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">Catalog Source</dt>
                <dd className="text-right font-medium text-[var(--ny-text)]">
                  {opportunity.sourceName}
                </dd>
              </div>
              {opportunity.sourceUrl && (
                <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                  <dt className="text-[var(--ny-text-muted)]">Source Reference</dt>
                  <dd className="max-w-[190px] truncate text-right font-mono-code text-[11px] text-[var(--ny-accent-text)]">
                    <a
                      href={opportunity.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {opportunity.sourceUrl}
                    </a>
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">
                  Last-Verified Date
                </dt>
                <dd className="font-mono-code text-[var(--ny-accent-text)]">
                  {opportunity.lastVerifiedAt}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--ny-border)] pb-2">
                <dt className="text-[var(--ny-text-muted)]">States Covered</dt>
                <dd className="text-right text-[var(--ny-text-secondary)]">
                  {opportunity.eligibleStates.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ny-text-muted)]">
                  Official / Demonstration Source Link
                </dt>
                <dd className="mt-1.5">
                  <a
                    href={opportunity.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3 py-2 font-mono-code text-[11px] text-[var(--ny-gold-text)] hover:border-[var(--ny-gold-border)]"
                  >
                    <span className="truncate">{opportunity.officialUrl}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  </a>
                </dd>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ny-text-muted)]">
                  Demonstration entries use reserved{" "}
                  <code className="rounded bg-[var(--ny-surface-alt)] px-1 py-0.5 font-mono-code text-[10px] text-[var(--ny-gold-text)]">
                    .example
                  </code>{" "}
                  domains so no real government endorsement or external scheme
                  claim is implied.
                </p>
                <ReportIssueButton slug={opportunity.slug} />
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

import React from "react";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { EligibilityVerdict, OpportunityCategory } from "@/types";
import { CATEGORY_LABELS } from "@/lib/eligibility";

export function CategoryBadge({ category }: { category: OpportunityCategory }) {
  const styles: Record<OpportunityCategory, string> = {
    scholarship:
      "border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]",
    internship:
      "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]",
    fellowship:
      "border-[var(--ny-info-border)] bg-[var(--ny-info-soft)] text-[var(--ny-info-text)]",
    competition:
      "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)]",
    government_scheme:
      "border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]",
    mentorship:
      "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]",
    skill_development:
      "border-[var(--ny-info-border)] bg-[var(--ny-info-soft)] text-[var(--ny-info-text)]",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[category]}`}
    >
      {CATEGORY_LABELS[category]}
    </span>
  );
}

export function EligibilityBadge({
  status,
  compact = false,
}: {
  status: EligibilityVerdict;
  compact?: boolean;
}) {
  if (status === "eligible") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ny-accent-text)]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? "Eligible" : "Eligible"}</span>
      </span>
    );
  }
  if (status === "not_eligible") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ny-danger-text)]">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>Not Eligible</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ny-gold-text)]">
      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? "More Info Needed" : "Needs More Information"}</span>
    </span>
  );
}

export function DeadlineBadge({
  deadline,
  deadlineType,
}: {
  deadline: string;
  deadlineType: "fixed" | "rolling";
}) {
  if (deadlineType === "rolling" || deadline === "rolling") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2.5 py-0.5 text-xs font-medium text-[var(--ny-text-secondary)]">
        <Clock className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
        <span>Rolling Intake</span>
      </span>
    );
  }

  const target = new Date(deadline + "T00:00:00Z");
  const todayIso = new Date().toISOString().slice(0, 10);
  const now = new Date(todayIso + "T00:00:00Z");
  const diffDays = Math.ceil(
    (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
  );
  const expired = diffDays < 0;
  const urgent = diffDays >= 0 && diffDays <= 14;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        expired
          ? "border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]"
          : urgent
            ? "border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
            : "border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-secondary)]"
      }`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span>
        {expired
          ? `Closed (${deadline})`
          : urgent
            ? `${deadline} (${diffDays}d left)`
            : deadline}
      </span>
    </span>
  );
}

export function DemoDataBadge({
  status = "demonstration_record",
}: {
  status?: "demonstration_record" | "verified_source" | "unverified" | "expired";
}) {
  if (status === "verified_source") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--ny-accent-text)]">
        <ShieldCheck className="h-3 w-3" />
        Verified Source
      </span>
    );
  }
  if (status === "expired") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--ny-danger-text)]">
        <ShieldAlert className="h-3 w-3" />
        Expired
      </span>
    );
  }
  if (status === "unverified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--ny-gold-text)]">
        <ShieldAlert className="h-3 w-3" />
        Unverified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase text-[var(--ny-gold-text)]">
      DEMO DATA
    </span>
  );
}

export function ApplicationTypeBadge({
  applicationType = "external_portal",
}: {
  applicationType?: "internal_nayora" | "external_portal";
}) {
  if (applicationType === "internal_nayora") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ny-accent-text)]">
        <Sparkles className="h-3 w-3" />
        Apply inside NAYORA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ny-text-secondary)]">
      <ExternalLink className="h-3 w-3" />
      Guided + External Portal
    </span>
  );
}

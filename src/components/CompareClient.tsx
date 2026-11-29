"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Scale } from "lucide-react";
import type { EligibilityEvaluation, Opportunity } from "@/types";
import {
  ApplicationTypeBadge,
  CategoryBadge,
  DeadlineBadge,
  DemoDataBadge,
  EligibilityBadge,
} from "./StatusBadges";

interface OppWithEval {
  opportunity: Opportunity;
  evaluation: EligibilityEvaluation;
}

export function CompareClient({
  items,
  initialSelectedIds,
}: {
  items: OppWithEval[];
  initialSelectedIds: string[];
}) {
  const defaultIds = useMemo(() => {
    const valid = initialSelectedIds.filter((id) =>
      items.some((i) => i.opportunity.id === id || i.opportunity.slug === id)
    );
    if (valid.length >= 2) return valid.slice(0, 3);
    return items.slice(0, 3).map((i) => i.opportunity.id);
  }, [initialSelectedIds, items]);

  const [selectedIds, setSelectedIds] = useState<string[]>(defaultIds);

  const selectedItems = useMemo(() => {
    return selectedIds
      .map((id) =>
        items.find((i) => i.opportunity.id === id || i.opportunity.slug === id)
      )
      .filter((x): x is OppWithEval => Boolean(x));
  }, [items, selectedIds]);

  const updateSlot = (slotIndex: number, oppId: string) => {
    setSelectedIds((prev) => {
      const next = [...prev];
      next[slotIndex] = oppId;
      return next;
    });
  };

  return (
    <div className="mt-8 space-y-6">
      {/* Slot Selectors */}
      <div className="nayora-panel grid gap-4 rounded-2xl p-5 md:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div key={idx}>
            <label
              htmlFor={`compare-slot-${idx}`}
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]"
            >
              Slot {idx + 1} {idx === 2 ? "(Optional)" : ""}
            </label>
            <select
              id={`compare-slot-${idx}`}
              value={selectedIds[idx] ?? ""}
              onChange={(e) => updateSlot(idx, e.target.value)}
              className="nayora-input mt-1.5 w-full rounded-xl px-3 py-2 text-xs"
            >
              {idx === 2 && <option value="">None (Compare 2 items)</option>}
              {items.map((item) => (
                <option key={item.opportunity.id} value={item.opportunity.id}>
                  {item.opportunity.title}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {/* Comparison Matrix */}
      <div className="nayora-panel overflow-x-auto rounded-2xl">
        <table className="w-full min-w-[700px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--ny-border)] bg-[var(--ny-surface-alt)]">
              <th className="w-44 p-4 font-display text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
                Criteria
              </th>
              {selectedItems.map(({ opportunity }) => (
                <th key={opportunity.id} className="p-4 align-top">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CategoryBadge category={opportunity.category} />
                    <DemoDataBadge status={opportunity.verificationStatus} />
                  </div>
                  <Link
                    href={`/opportunities/${opportunity.slug}`}
                    className="mt-2 block font-display text-sm font-bold text-[var(--ny-text)] hover:text-[var(--ny-accent-text)]"
                  >
                    {opportunity.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] font-normal text-[var(--ny-text-muted)]">
                    {opportunity.organization}
                  </p>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ny-border)]">
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Your Eligibility
              </td>
              {selectedItems.map(({ opportunity, evaluation }) => (
                <td key={opportunity.id} className="p-4">
                  <EligibilityBadge status={evaluation.status} />
                  <p className="mt-1.5 text-[11px] text-[var(--ny-text-muted)]">
                    {evaluation.summaryHeadline}
                  </p>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Funding / Stipend
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 font-medium text-[var(--ny-text)]">
                  {opportunity.stipendOrAmountLabel}
                  <span className="mt-1 block text-[11px] text-[var(--ny-text-muted)]">
                    {opportunity.isPaid ? "Paid / Financial Benefit" : "Free Mentorship / Training"}
                  </span>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Application Deadline
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4">
                  <DeadlineBadge
                    deadline={opportunity.deadline}
                    deadlineType={opportunity.deadlineType}
                  />
                  <span className="mt-1 block text-[11px] text-[var(--ny-text-muted)]">
                    Opens: {opportunity.applicationStartDate}
                  </span>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Location & Format
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 text-[var(--ny-text-secondary)]">
                  {opportunity.locationLabel}
                  <span className="mt-1 block uppercase text-[10px] text-[var(--ny-text-muted)]">
                    Mode: {opportunity.locationMode}
                  </span>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Education & Age
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 text-[var(--ny-text-secondary)]">
                  <p>{opportunity.educationRequirementText}</p>
                  <p className="mt-1 text-[11px] text-[var(--ny-text-muted)]">
                    Age: {opportunity.ageCriteriaText}
                  </p>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Income Criteria
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 text-[var(--ny-text-secondary)]">
                  {opportunity.incomeCriteriaText}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Required Documents
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 text-[var(--ny-text-secondary)]">
                  <ul className="space-y-1">
                    {opportunity.requiredDocuments.map((d) => (
                      <li key={d} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[var(--ny-accent-text)]" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-4 font-semibold text-[var(--ny-text-secondary)]">
                Submission Mode & Actions
              </td>
              {selectedItems.map(({ opportunity }) => (
                <td key={opportunity.id} className="p-4 space-y-2.5">
                  <ApplicationTypeBadge
                    applicationType={opportunity.applicationType}
                  />
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/opportunities/${opportunity.slug}/apply`}
                      className="nayora-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
                    >
                      <span>Apply Now</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                    <Link
                      href={`/opportunities/${opportunity.slug}`}
                      className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
                    >
                      Details
                    </Link>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 text-xs text-[var(--ny-text-muted)]">
        <Scale className="h-4 w-4 text-[var(--ny-accent-text)]" />
        <span>
          Tip: You can also pick up to 3 cards directly from{" "}
          <Link
            href="/opportunities"
            className="font-semibold text-[var(--ny-accent-text)] hover:underline"
          >
            Discover Opportunities
          </Link>{" "}
          using the Compare toggle on each opportunity card.
        </span>
      </div>
    </div>
  );
}

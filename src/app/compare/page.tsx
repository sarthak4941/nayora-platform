import React from "react";
import { Scale } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  evaluateAllOpportunitiesForProfile,
  getProfileByUserId,
} from "@/lib/repository";
import { CompareClient } from "@/components/CompareClient";

export const dynamic = "force-dynamic";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const idsParam = typeof params.ids === "string" ? params.ids : "";
  const initialSelectedIds = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const items = evaluateAllOpportunitiesForProfile(profile);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <Scale className="h-3.5 w-3.5" />
          Side-by-Side Decision Aid
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Compare Opportunities Side by Side
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Inspect eligibility rules, stipends, deadlines, documents, and delivery
          modes across up to three opportunities before committing application
          time.
        </p>
      </div>

      <CompareClient items={items} initialSelectedIds={initialSelectedIds} />
    </div>
  );
}

import React from "react";
import { ShieldCheck } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getAllOpportunities, getProfileByUserId } from "@/lib/repository";
import { EligibilityCheckerClient } from "@/components/EligibilityCheckerClient";

export const dynamic = "force-dynamic";

export default async function EligibilityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const selected =
    typeof params.opportunity === "string" ? params.opportunity : undefined;

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const opportunities = getAllOpportunities();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Deterministic Rule Verification
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Transparent Eligibility Checker
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ny-text-secondary)]">
          Every eligibility outcome — <strong>Eligible</strong>,{" "}
          <strong>Not Eligible</strong>, or <strong>Needs More Info</strong> —
          is computed deterministically against explicit rules. AI never guesses
          or overrides your eligibility decision.
        </p>
      </div>

      <EligibilityCheckerClient
        opportunities={opportunities}
        savedProfile={profile}
        initialSelectedSlug={selected}
      />
    </div>
  );
}

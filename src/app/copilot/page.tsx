import React from "react";
import { Sparkles } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  getAllOpportunities,
  getProfileByUserId,
  listCopilotInteractions,
} from "@/lib/repository";
import { CopilotClient } from "@/components/CopilotClient";

export const dynamic = "force-dynamic";

export default async function CopilotPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const oppParam =
    typeof params.opportunity === "string" ? params.opportunity : undefined;

  const user = await getSessionUser();
  const profile = user ? getProfileByUserId(user.id) : null;
  const opportunities = getAllOpportunities();
  const history = user ? listCopilotInteractions(user.id, 12) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Integrated Guidance Assistant
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          NAYORA AI Copilot
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-[var(--ny-text-secondary)]">
          Ask questions about opportunities, verify profile gaps, decode
          application criteria, and draft starter responses — always grounded in
          NAYORA&apos;s deterministic eligibility rules.
        </p>
      </div>

      <CopilotClient
        opportunities={opportunities}
        profile={profile}
        initialSlug={oppParam}
        initialHistory={history}
      />
    </div>
  );
}

import React from "react";
import { redirect } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  getAllOpportunities,
  listApplications,
  listUserDocuments,
} from "@/lib/repository";
import { ApplicationTrackerClient } from "@/components/ApplicationTrackerClient";
import { DocumentVaultPanel } from "@/components/DocumentVaultPanel";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/auth?next=/applications");
  }

  const applications = listApplications(user.id);
  const allOpportunities = getAllOpportunities();
  const vaultDocs = listUserDocuments(user.id);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
          Application Management
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Application Tracker, Checklists & Timeline
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Manage your guided applications from discovery through selection,
          attach required documents to checklists, and review submission
          reference IDs and milestones.
        </p>
      </div>

      <ApplicationTrackerClient
        initialApplications={applications}
        allOpportunities={allOpportunities}
        authenticated={true}
      />

      <DocumentVaultPanel initialDocuments={vaultDocs} authenticated={true} />
    </div>
  );
}

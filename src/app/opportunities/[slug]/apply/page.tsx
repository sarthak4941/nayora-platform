import React from "react";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import {
  createOrGetApplication,
  getOpportunityBySlugOrId,
  getProfileByUserId,
  listUserDocuments,
  recordRecentlyViewed,
} from "@/lib/repository";
import { ApplyWizardClient } from "@/components/ApplyWizardClient";

export const dynamic = "force-dynamic";

export default async function ApplyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const opp = getOpportunityBySlugOrId(slug);
  if (!opp) {
    notFound();
  }

  const user = await getSessionUser();
  if (!user) {
    redirect(`/auth?next=${encodeURIComponent(`/opportunities/${opp.slug}/apply`)}`);
  }

  recordRecentlyViewed(user.id, opp.id);
  const profile = getProfileByUserId(user.id);
  const application = createOrGetApplication(user.id, opp.id, "medium");
  const vaultDocuments = listUserDocuments(user.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <ApplyWizardClient
        user={user}
        profile={profile}
        initialApplication={application}
        vaultDocuments={vaultDocuments}
      />
    </div>
  );
}

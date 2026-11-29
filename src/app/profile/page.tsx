import React from "react";
import { redirect } from "next/navigation";
import { UserCheck } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getProfileByUserId, listUserDocuments } from "@/lib/repository";
import { StudentProfileForm } from "@/components/StudentProfileForm";
import { ProfileAccountHeader } from "@/components/ProfileAccountHeader";
import { DocumentVaultPanel } from "@/components/DocumentVaultPanel";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/auth?next=/profile");
  }
  const profile = getProfileByUserId(user.id);
  const documents = listUserDocuments(user.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-6">
        <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Student Profile & Private Account
        </span>
        <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
          Manage Your Student Profile
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ny-text-secondary)]">
          Updates saved here immediately recalculate deterministic eligibility
          results across your Dashboard, Discovery, Eligibility Checker, and
          guided Apply forms.
        </p>
      </div>

      <ProfileAccountHeader user={user} />

      <div className="mt-8">
        <StudentProfileForm
          key={profile?.userId ?? "new-profile"}
          mode="editor"
          initialProfile={profile}
        />
      </div>

      <div className="mt-10">
        <DocumentVaultPanel
          initialDocuments={documents}
          authenticated={true}
        />
      </div>
    </div>
  );
}

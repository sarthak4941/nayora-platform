import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getProfileByUserId } from "@/lib/repository";
import { StudentProfileForm } from "@/components/StudentProfileForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/auth?mode=register&next=/onboarding");
  }
  const profile = getProfileByUserId(user.id);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--ny-border)] pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono-code text-xs uppercase tracking-[0.16em] text-[var(--ny-accent-text)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            India-First Student Onboarding
          </span>
          <h1 className="mt-2 font-display text-3xl font-bold text-[var(--ny-text)]">
            Build Your Reusable Student Profile
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ny-text-secondary)]">
            Tell NAYORA your course, state, and academic background once.
            Sensitive details such as household income are strictly optional.
          </p>
        </div>

        {profile?.onboardingCompleted ? (
          <Link
            href="/dashboard"
            className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <span>Go to Dashboard</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
          </Link>
        ) : (
          !user && (
            <Link
              href="/auth?next=/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-gold-text)]"
            >
              <span>Sign In / Demo Student</span>
            </Link>
          )
        )}
      </div>

      <div className="mt-8">
        <StudentProfileForm mode="wizard" initialProfile={profile} />
      </div>
    </div>
  );
}

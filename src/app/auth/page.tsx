import React from "react";
import { getSessionUser } from "@/lib/auth";
import { getOtpProviderStatus } from "@/lib/otp-auth";
import { AuthPageClient } from "@/components/AuthPageClient";

export const dynamic = "force-dynamic";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const modeParam = params.mode === "register" ? "register" : "login";
  const nextPath =
    typeof params.next === "string" ? params.next : "/dashboard";

  const user = await getSessionUser();
  const otpProviders = getOtpProviderStatus();

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <AuthPageClient
        initialMode={modeParam}
        nextPath={nextPath}
        isAuthenticated={Boolean(user)}
        currentUserContact={
          user
            ? user.email.endsWith("@phone.nayora.local") && user.phone
              ? user.phone
              : user.email
            : undefined
        }
        emailOtpAvailable={otpProviders.emailConfigured}
        emailDomainPending={otpProviders.emailDomainPending}
        smsOtpAvailable={otpProviders.smsConfigured}
      />
    </div>
  );
}

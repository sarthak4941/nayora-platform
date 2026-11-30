"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { StudentProfile } from "@/types";
import { useSession } from "./SessionProvider";
import { NayoraLogo } from "./NayoraLogo";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const COUNTRY_CODES = [
  { code: "+91", label: "IN +91" },
  { code: "+1", label: "US/CA +1" },
  { code: "+44", label: "UK +44" },
  { code: "+971", label: "UAE +971" },
  { code: "+65", label: "SG +65" },
  { code: "+61", label: "AU +61" },
];

type AuthMethod = "email_otp" | "sms_otp" | "password";

export function AuthPageClient({
  initialMode,
  nextPath,
  isAuthenticated,
  currentUserContact,
  emailOtpAvailable,
  emailDomainPending = false,
  smsOtpAvailable,
}: {
  initialMode: "login" | "register";
  nextPath: string;
  isAuthenticated: boolean;
  currentUserContact?: string;
  emailOtpAvailable: boolean;
  emailDomainPending?: boolean;
  smsOtpAvailable: boolean;
}) {
  const router = useRouter();
  const { refreshSession, activateDemoAccount, logout } = useSession();

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [method, setMethod] = useState<AuthMethod>("email_otp");

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [mobileLocal, setMobileLocal] = useState("");
  const [optionalEmailForSms, setOptionalEmailForSms] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Real OTP verification state
  const [challengeId, setChallengeId] = useState("");
  const [otpSentDestination, setOtpSentDestination] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/dashboard";

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const resetMessagesAndChallenge = () => {
    setFieldErrors({});
    setServerError("");
    setSuccessMsg("");
    setChallengeId("");
    setOtpSentDestination("");
    setOtpCode("");
  };

  const getFullPhone = () => {
    const cleanLocal = mobileLocal.trim().replace(/[\s()-]+/g, "");
    if (cleanLocal.startsWith("+")) return cleanLocal;
    return `${countryCode}${cleanLocal.replace(/^0+/, "")}`;
  };

  const redirectAfterAuth = async (
    isNew: boolean,
    profile: StudentProfile | null | undefined
  ) => {
    await refreshSession();
    const shouldOnboard = isNew || !profile || !profile.onboardingCompleted;
    const destination = shouldOnboard ? "/onboarding" : safeNext;
    setSuccessMsg(
      shouldOnboard
        ? "Verified! Redirecting you to complete your student profile..."
        : "Signed in securely. Opening your NAYORA workspace..."
    );
    router.push(destination);
    router.refresh();
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    const errs: Record<string, string> = {};

    if (mode === "register" && displayName.trim().length < 2) {
      errs.displayName = "Please enter your full name (at least 2 characters).";
    }

    if (method === "email_otp") {
      if (!email.trim() || !EMAIL_RE.test(email.trim())) {
        errs.email = "Please enter a valid email address (e.g., student@college.edu).";
      }
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        return;
      }
      setFieldErrors({});
      setSubmitting(true);
      try {
        const cleanEmail = email.trim().toLowerCase();
        const res = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            action: "request_email_otp",
            intent: mode,
            email: cleanEmail,
            displayName: mode === "register" ? displayName.trim() : undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          challengeId?: string;
          cooldownSeconds?: number;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.challengeId) {
          if (data.cooldownSeconds && data.cooldownSeconds > 0) {
            setCooldownSeconds(data.cooldownSeconds);
          }
          setServerError(data.error || "Unable to send email verification code.");
          return;
        }
        setChallengeId(data.challengeId);
        setOtpSentDestination(cleanEmail);
        setOtpCode("");
        setCooldownSeconds(data.cooldownSeconds ?? 60);
        setSuccessMsg(
          `A 6-digit verification code was sent to ${cleanEmail}. Check your inbox and enter it below within 10 minutes.`
        );
      } catch {
        setServerError("Unable to contact verification service. Please try again.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Mobile SMS OTP
    const fullPhone = getFullPhone();
    if (!/^\+[1-9]\d{7,14}$/.test(fullPhone)) {
      errs.phone = "Enter a valid mobile number with country code (e.g., +91 9876543210).";
    } else if (fullPhone.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(fullPhone)) {
      errs.phone = "Enter a valid 10-digit Indian mobile number after +91.";
    }
    if (
      mode === "register" &&
      optionalEmailForSms.trim() &&
      !EMAIL_RE.test(optionalEmailForSms.trim())
    ) {
      errs.optionalEmail = "Enter a valid email address or leave it blank.";
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "request_sms_otp",
          intent: mode,
          phone: fullPhone,
          displayName: mode === "register" ? displayName.trim() : undefined,
          email:
            mode === "register" && optionalEmailForSms.trim()
              ? optionalEmailForSms.trim().toLowerCase()
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        challengeId?: string;
        cooldownSeconds?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.challengeId) {
        if (data.cooldownSeconds && data.cooldownSeconds > 0) {
          setCooldownSeconds(data.cooldownSeconds);
        }
        setServerError(data.error || "Unable to send SMS verification code.");
        return;
      }
      setChallengeId(data.challengeId);
      setOtpSentDestination(fullPhone);
      setOtpCode("");
      setCooldownSeconds(data.cooldownSeconds ?? 60);
      setSuccessMsg(
        `An SMS verification code was sent to ${fullPhone}. Enter it below within 10 minutes.`
      );
    } catch {
      setServerError("Unable to contact SMS verification service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    const cleanOtp = otpCode.trim();
    if (!/^\d{4,8}$/.test(cleanOtp)) {
      setFieldErrors({ otp: "Enter the 6-digit verification code sent to you." });
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const isEmail = method === "email_otp";
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: isEmail ? "verify_email_otp" : "verify_sms_otp",
          challengeId,
          email: isEmail ? otpSentDestination : undefined,
          phone: !isEmail ? otpSentDestination : undefined,
          code: cleanOtp,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        isNewAccount?: boolean;
        profile?: StudentProfile | null;
      };
      if (!res.ok || !data.ok) {
        setServerError(data.error || "Verification code could not be confirmed.");
        return;
      }
      await redirectAfterAuth(Boolean(data.isNewAccount), data.profile);
    } catch {
      setServerError("Verification failed due to a network issue. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    if (mode === "register") {
      setMethod("email_otp");
      setServerError(
        "Please verify your email or mobile OTP to create your NAYORA student account."
      );
      return;
    }
    const errs: Record<string, string> = {};
    if (!email.trim() || !EMAIL_RE.test(email.trim())) {
      errs.email = "Please enter a valid email address (e.g., ananya@college.edu).";
    }
    if (!password) {
      errs.password = "Please enter your password.";
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "login",
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        profile?: StudentProfile | null;
      };
      if (!res.ok || !data.ok) {
        setServerError(data.error || "Authentication could not be completed.");
        return;
      }
      await redirectAfterAuth(false, data.profile);
    } catch {
      setServerError(
        "Unable to connect to authentication service. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setServerError("");
    setSuccessMsg("");
    setDemoBusy(true);
    try {
      const ok = await activateDemoAccount();
      if (!ok) {
        setServerError("Failed to launch demo session.");
        return;
      }
      setSuccessMsg("Opened Demo Preview as Sarthak Patel. Redirecting...");
      router.push(safeNext);
      router.refresh();
    } finally {
      setDemoBusy(false);
    }
  };

  if (isAuthenticated) {
    return (
      <div className="nayora-panel mx-auto max-w-lg rounded-2xl p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-[var(--ny-text)]">
          Welcome to NAYORA
        </h1>
        <p className="mt-1 text-xs font-medium text-[var(--ny-accent-text)]">
          Your next opportunity starts here.
        </p>
        <p className="mt-3 text-sm text-[var(--ny-text-muted)]">
          Signed in as{" "}
          <span className="font-medium text-[var(--ny-text)]">
            {currentUserContact}
          </span>
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/dashboard"
            className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
          >
            <span>Go to Student Dashboard</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.refresh();
            }}
            className="nayora-btn-secondary rounded-xl px-4 py-2.5 text-sm font-medium"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
      <div className="nayora-panel rounded-2xl p-6 sm:p-8 lg:col-span-7">
        {/* Header Branding + Login / Create Account Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] pb-5">
          <NayoraLogo size="sm" />
          <div className="inline-flex rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-1">
            <button
              type="button"
              data-testid="auth-mode-login"
              onClick={() => {
                setMode("login");
                resetMessagesAndChallenge();
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "login"
                  ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                  : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              data-testid="auth-mode-register"
              onClick={() => {
                setMode("register");
                if (method === "password") {
                  setMethod("email_otp");
                }
                resetMessagesAndChallenge();
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "register"
                  ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                  : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              }`}
            >
              Create Account
            </button>
          </div>
        </div>

        <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-[var(--ny-text)] sm:text-3xl">
          Welcome to NAYORA
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[var(--ny-accent-text)]">
          Your next opportunity starts here.
        </p>
        <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
          {mode === "login"
            ? "Verify your identity to access your private student profile, eligibility matches, and applications."
            : "Create your verified student account to unlock personalized scholarships, internships, and your Document Vault."}
        </p>

        {/* Auth Method Selector */}
        <div
          role="tablist"
          aria-label="Verification method"
          className={`mt-5 grid gap-2 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-1 ${
            mode === "register" ? "grid-cols-2" : "grid-cols-3"
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={method === "email_otp"}
            onClick={() => {
              setMethod("email_otp");
              resetMessagesAndChallenge();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
              method === "email_otp"
                ? "bg-[var(--ny-surface-solid)] text-[var(--ny-accent-text)] shadow-sm border border-[var(--ny-border)]"
                : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
            }`}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Email OTP</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={method === "sms_otp"}
            onClick={() => {
              setMethod("sms_otp");
              resetMessagesAndChallenge();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
              method === "sms_otp"
                ? "bg-[var(--ny-surface-solid)] text-[var(--ny-accent-text)] shadow-sm border border-[var(--ny-border)]"
                : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
            }`}
          >
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span>Mobile OTP</span>
          </button>
          {mode === "login" && (
            <button
              type="button"
              role="tab"
              aria-selected={method === "password"}
              onClick={() => {
                setMethod("password");
                resetMessagesAndChallenge();
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                method === "password"
                  ? "bg-[var(--ny-surface-solid)] text-[var(--ny-accent-text)] shadow-sm border border-[var(--ny-border)]"
                  : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>Password</span>
            </button>
          )}
        </div>

        {/* Honest Provider Availability Notice when credentials are missing on server */}
        {method === "email_otp" && !emailOtpAvailable && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-3 text-xs text-[var(--ny-gold-text)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {emailDomainPending
                ? "Public email registration requires a verified NAYORA sender domain configured by the administrator."
                : "Live email OTP delivery is currently unavailable until server email delivery credentials are configured by the administrator."}
            </span>
          </div>
        )}
        {method === "sms_otp" && !smsOtpAvailable && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-3 text-xs text-[var(--ny-gold-text)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Live mobile SMS OTP delivery is currently unavailable until SMS gateway
              credentials are configured by the administrator.
            </span>
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3.5 text-xs text-[var(--ny-danger-text)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-3.5 text-xs text-[var(--ny-accent-text)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* OTP Step 2: Enter Code */}
        {(method === "email_otp" || method === "sms_otp") && challengeId ? (
          <form onSubmit={handleVerifyOtp} noValidate className="mt-6 space-y-4">
            <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5 text-xs text-[var(--ny-text-secondary)]">
              <p>
                Sending verification code to{" "}
                <strong className="text-[var(--ny-text)]">
                  {otpSentDestination}
                </strong>
              </p>
              <button
                type="button"
                onClick={resetMessagesAndChallenge}
                className="mt-1 font-medium text-[var(--ny-accent-text)] hover:underline"
              >
                Use a different {method === "email_otp" ? "email" : "mobile number"}
              </button>
            </div>

            <div>
              <label
                htmlFor="auth-otp-code"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Enter 6-Digit Verification Code{" "}
                <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="auth-otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="6-digit OTP"
                className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono-code text-base tracking-[0.3em]"
              />
              {fieldErrors.otp && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.otp}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="nayora-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying Code...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    Verify &amp; {mode === "login" ? "Sign In" : "Create Account"}
                  </span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between text-xs text-[var(--ny-text-muted)]">
              <span>Code expires in 10 minutes</span>
              <button
                type="button"
                disabled={cooldownSeconds > 0 || submitting}
                onClick={(e) => handleRequestOtp(e as unknown as React.FormEvent)}
                className="inline-flex items-center gap-1 font-semibold text-[var(--ny-accent-text)] hover:underline disabled:opacity-50 disabled:no-underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>
                  {cooldownSeconds > 0
                    ? `Resend in ${cooldownSeconds}s`
                    : "Resend OTP"}
                </span>
              </button>
            </div>
          </form>
        ) : method === "email_otp" ? (
          <form onSubmit={handleRequestOtp} noValidate className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-otp-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Full Name <span className="text-[var(--ny-gold-text)]">*</span>
                </label>
                <input
                  id="auth-otp-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Ananya Verma"
                  className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                {fieldErrors.displayName && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.displayName}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="auth-otp-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Email Address <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="auth-otp-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@college.edu"
                className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || cooldownSeconds > 0}
              className="nayora-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending Verification Code...</span>
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" />
                  <span>
                    {cooldownSeconds > 0
                      ? `Wait ${cooldownSeconds}s to Send OTP`
                      : "Send Email Verification Code"}
                  </span>
                </>
              )}
            </button>
          </form>
        ) : method === "sms_otp" ? (
          <form onSubmit={handleRequestOtp} noValidate className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-sms-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Full Name <span className="text-[var(--ny-gold-text)]">*</span>
                </label>
                <input
                  id="auth-sms-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Rohan Kulkarni"
                  className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                {fieldErrors.displayName && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.displayName}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="auth-sms-phone"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Mobile Number with Country Code{" "}
                <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <div className="mt-1.5 flex gap-2">
                <select
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="nayora-input w-28 shrink-0 rounded-xl px-2.5 py-2.5 text-sm"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  id="auth-sms-phone"
                  type="tel"
                  autoComplete="tel-national"
                  value={mobileLocal}
                  onChange={(e) => setMobileLocal(e.target.value)}
                  placeholder="98765 43210"
                  className="nayora-input flex-1 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              {fieldErrors.phone && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-sms-optional-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Recovery Email (Optional)
                </label>
                <input
                  id="auth-sms-optional-email"
                  type="email"
                  autoComplete="email"
                  value={optionalEmailForSms}
                  onChange={(e) => setOptionalEmailForSms(e.target.value)}
                  placeholder="optional@college.edu"
                  className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                {fieldErrors.optionalEmail && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.optionalEmail}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || cooldownSeconds > 0}
              className="nayora-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending SMS Code...</span>
                </>
              ) : (
                <>
                  <Phone className="h-4 w-4" />
                  <span>
                    {cooldownSeconds > 0
                      ? `Wait ${cooldownSeconds}s to Send SMS OTP`
                      : "Send SMS Verification Code"}
                  </span>
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit} noValidate className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Full Name <span className="text-[var(--ny-gold-text)]">*</span>
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Ananya Verma"
                  className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                {fieldErrors.displayName && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.displayName}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Email Address <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@college.edu"
                className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Password {mode === "register" && "(Minimum 8 characters)"}{" "}
                <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="nayora-input w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Confirm Password <span className="text-[var(--ny-gold-text)]">*</span>
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="nayora-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
                {fieldErrors.confirmPassword && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="nayora-btn-primary mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {mode === "login" ? "Signing in..." : "Creating account..."}
                  </span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  <span>
                    {mode === "login"
                      ? "Sign In with Password"
                      : "Create Account & Continue"}
                  </span>
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Right Column: Demo Exploration (clearly marked Preview) + Security Info */}
      <aside className="space-y-5 lg:col-span-5">
        <div className="nayora-panel rounded-2xl p-6">
          <span className="font-mono-code text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ny-gold-text)]">
            Demo Mode (Sample Data Preview)
          </span>
          <h2 className="mt-2 font-display text-lg font-bold text-[var(--ny-text)]">
            Explore with a Pre-Filled Demo Profile
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
            Try NAYORA with sample student data (<strong>Sarthak Patel</strong>,
            Pune, Maharashtra). Demo preview data stays completely separate from
            real verified student accounts.
          </p>
          <div className="mt-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3 py-2 font-mono-code text-[11px] text-[var(--ny-text-muted)]">
            <div>Demo ID: aarav.sharma@nayora.demo</div>
            <div>Password: NayoraDemo!2026</div>
          </div>
          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={demoBusy}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--ny-gold-text)] hover:opacity-90 disabled:opacity-60"
          >
            {demoBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>Sign In as Demo Student</span>
          </button>
        </div>

        <div className="nayora-panel rounded-2xl p-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ny-accent-text)]">
            <ShieldCheck className="h-4 w-4" />
            <span>Student Privacy &amp; Verification Security</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--ny-text-muted)]">
            <li>
              • One-time verification codes are cryptographically salted and hashed on
              the server with 10-minute expiry and attempt limits.
            </li>
            <li>
              • Sessions use HTTP-only HMAC-signed cookies so credentials are never
              exposed to browser JavaScript.
            </li>
            <li>
              • Your profile, saved items, applications, and Document Vault remain
              strictly isolated to your account ID.
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

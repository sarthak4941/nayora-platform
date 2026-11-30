"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Play,
  ShieldCheck,
  User,
} from "lucide-react";
import type { StudentProfile } from "@/types";
import { useSession } from "./SessionProvider";
import { NayoraLogo } from "./NayoraLogo";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type AuthView = "login" | "register" | "forgot";

export function AuthPageClient({
  initialMode,
  nextPath,
  isAuthenticated,
  currentUserContact,
}: {
  initialMode: "login" | "register";
  nextPath: string;
  isAuthenticated: boolean;
  currentUserContact?: string;
}) {
  const router = useRouter();
  const { refreshSession, activateDemoAccount } = useSession();

  const [view, setView] = useState<AuthView>(initialMode);

  // Form fields
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/dashboard";

  function switchView(v: AuthView) {
    setView(v);
    setFieldErrors({});
    setServerError("");
    setSuccessMsg("");
    setForgotSent(false);
    setPassword("");
    setConfirmPassword("");
  }

  async function redirectAfterAuth(
    isNewAccount: boolean,
    profile: StudentProfile | null
  ) {
    await refreshSession();
    if (isNewAccount && !profile) {
      router.push("/onboarding");
    } else {
      router.push(safeNext);
    }
    router.refresh();
  }

  // ── REGISTER ──────────────────────────────────────────────────────────────
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    const errs: Record<string, string> = {};
    if (displayName.trim().length < 2) {
      errs.displayName = "Please enter your full name (at least 2 characters).";
    }
    if (!email.trim() || !EMAIL_RE.test(email.trim())) {
      errs.email = "Please enter a valid email address.";
    }
    if (password.length < 8) {
      errs.password = "Password must be at least 8 characters.";
    }
    if (password !== confirmPassword) {
      errs.confirmPassword = "Passwords do not match.";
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
          action: "register",
          email: email.trim().toLowerCase(),
          password,
          displayName: displayName.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        profile?: StudentProfile | null;
      };
      if (!res.ok || !data.ok) {
        setServerError(data.error || "Registration could not be completed.");
        return;
      }
      await redirectAfterAuth(true, data.profile ?? null);
    } catch {
      setServerError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── LOGIN ─────────────────────────────────────────────────────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    const errs: Record<string, string> = {};
    if (!email.trim() || !EMAIL_RE.test(email.trim())) {
      errs.email = "Please enter a valid email address.";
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
        setServerError(data.error || "Incorrect email or password.");
        return;
      }
      await redirectAfterAuth(false, data.profile ?? null);
    } catch {
      setServerError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── FORGOT PASSWORD ───────────────────────────────────────────────────────
  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    if (!forgotEmail.trim() || !EMAIL_RE.test(forgotEmail.trim())) {
      setFieldErrors({ forgotEmail: "Please enter a valid email address." });
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          email: forgotEmail.trim().toLowerCase(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        emailUnavailable?: boolean;
      };
      if (data.emailUnavailable) {
        setServerError(
          "Password recovery by email is temporarily unavailable because email delivery is not yet configured. Please contact the administrator to reset your password."
        );
        return;
      }
      if (!res.ok || !data.ok) {
        setServerError(data.error || "Could not send reset email.");
        return;
      }
      setForgotSent(true);
    } catch {
      setServerError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── DEMO ──────────────────────────────────────────────────────────────────
  const handleDemo = async () => {
    setDemoBusy(true);
    try {
      const ok = await activateDemoAccount();
      if (!ok) {
        setServerError("Failed to launch demo session.");
        return;
      }
      router.push(safeNext);
      router.refresh();
    } finally {
      setDemoBusy(false);
    }
  };

  // ── Already logged in ─────────────────────────────────────────────────────
  if (isAuthenticated) {
    return (
      <div className="nayora-panel mx-auto max-w-lg rounded-2xl p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-[var(--ny-text)]">
          Welcome back
        </h1>
        {currentUserContact && (
          <p className="mt-1 text-sm text-[var(--ny-text-muted)]">
            Signed in as {currentUserContact}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href={safeNext}
            className="nayora-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm"
          >
            <ArrowRight className="h-4 w-4" />
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // ── FORGOT PASSWORD VIEW ──────────────────────────────────────────────────
  if (view === "forgot") {
    return (
      <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_380px]">
        {/* Left branding */}
        <div className="hidden rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-8 lg:block">
          <NayoraLogo className="h-9 w-auto" />
          <h2 className="mt-8 font-display text-2xl font-bold text-[var(--ny-text)]">
            Reset your password
          </h2>
          <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
            Enter the email you registered with and we&apos;ll send a secure reset link.
          </p>
          <div className="mt-8 space-y-3 text-sm text-[var(--ny-text-muted)]">
            {[
              "One-time secure reset link",
              "Link expires in 1 hour",
              "No link in inbox? Check spam",
            ].map((t) => (
              <div key={t} className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--ny-accent-text)]" />
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right form */}
        <div className="nayora-panel rounded-2xl p-6">
          <NayoraLogo className="mb-4 h-8 w-auto lg:hidden" />
          <h1 className="font-display text-xl font-bold text-[var(--ny-text)]">
            Forgot Password
          </h1>

          {forgotSent ? (
            <div className="mt-6 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-4 text-sm text-[var(--ny-accent-text)]">
              <CheckCircle2 className="mb-2 h-5 w-5" />
              <p className="font-semibold">Reset link sent.</p>
              <p className="mt-1 text-[var(--ny-text-muted)]">
                If <strong>{forgotEmail}</strong> is registered, a password reset link has been sent. Check your inbox and spam folder.
              </p>
            </div>
          ) : (
            <form onSubmit={handleForgot} noValidate className="mt-5 space-y-4">
              {serverError && (
                <div className="flex items-start gap-2 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3 text-xs text-[var(--ny-danger-text)]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{serverError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Registered Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="student@college.edu"
                    className="nayora-input w-full rounded-xl py-2.5 pr-3.5 pl-9 text-sm"
                  />
                </div>
                {fieldErrors.forgotEmail && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {fieldErrors.forgotEmail}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="nayora-btn-primary mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4" />
                    <span>Send Reset Link</span>
                  </>
                )}
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-xs text-[var(--ny-text-muted)]">
            Remember your password?{" "}
            <button
              type="button"
              onClick={() => switchView("login")}
              className="font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              Sign In
            </button>
          </p>
        </div>
      </div>
    );
  }

  // ── LOGIN / REGISTER VIEW ─────────────────────────────────────────────────
  return (
    <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_380px]">
      {/* Left panel – branding / demo */}
      <div className="hidden rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-8 lg:flex lg:flex-col">
        <NayoraLogo className="h-9 w-auto" />
        <h2 className="mt-8 font-display text-2xl font-bold text-[var(--ny-text)]">
          {view === "register"
            ? "Start your NAYORA journey"
            : "Welcome back to NAYORA"}
        </h2>
        <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
          {view === "register"
            ? "Discover personalised scholarships, internships and fellowships matched to your profile."
            : "Access your saved opportunities, applications and AI Copilot."}
        </p>

        <div className="mt-8 space-y-3 text-sm text-[var(--ny-text-muted)]">
          {[
            "Student Document Vault — private and encrypted",
            "Gemini AI Copilot for eligibility guidance",
            "Application Tracker with smart deadlines",
          ].map((t) => (
            <div key={t} className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--ny-accent-text)]" />
              <span>{t}</span>
            </div>
          ))}
        </div>

        <div className="mt-auto pt-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
            Try Demo Preview
          </p>
          <button
            type="button"
            onClick={handleDemo}
            disabled={demoBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--ny-gold-text)] hover:opacity-90 disabled:opacity-60"
          >
            {demoBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>Demo Student Preview</span>
          </button>
        </div>
      </div>

      {/* Right panel – form */}
      <div className="nayora-panel rounded-2xl p-6">
        <NayoraLogo className="mb-4 h-8 w-auto lg:hidden" />

        {/* Mode toggle */}
        <div className="inline-flex rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-1">
          <button
            type="button"
            data-testid="auth-mode-login"
            onClick={() => switchView("login")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              view === "login"
                ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            data-testid="auth-mode-register"
            onClick={() => switchView("register")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              view === "register"
                ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
            }`}
          >
            Create Account
          </button>
        </div>

        <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-[var(--ny-text)] sm:text-3xl">
          Welcome to NAYORA
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[var(--ny-accent-text)]">
          Your next opportunity starts here.
        </p>
        <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
          {view === "login"
            ? "Sign in to access your profile, eligibility matches and applications."
            : "Create your student account to unlock personalised opportunities and your Document Vault."}
        </p>

        {serverError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3 text-xs text-[var(--ny-danger-text)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-3 text-xs text-[var(--ny-accent-text)]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form
          onSubmit={view === "register" ? handleRegister : handleLogin}
          noValidate
          className="mt-5 space-y-4"
        >
          {/* Full Name (register only) */}
          {view === "register" && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Full Name <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Ananya Verma"
                  className="nayora-input w-full rounded-xl py-2.5 pr-3.5 pl-9 text-sm"
                />
              </div>
              {fieldErrors.displayName && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.displayName}
                </p>
              )}
            </div>
          )}

          {/* Email */}
          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
            >
              Email Address <span className="text-[var(--ny-gold-text)]">*</span>
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@college.edu"
                className="nayora-input w-full rounded-xl py-2.5 pr-3.5 pl-9 text-sm"
              />
            </div>
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
            >
              Password <span className="text-[var(--ny-gold-text)]">*</span>
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={view === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="nayora-input w-full rounded-xl py-2.5 pr-10 pl-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                {fieldErrors.password}
              </p>
            )}
            {view === "register" && !fieldErrors.password && (
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                Minimum 8 characters.
              </p>
            )}
          </div>

          {/* Confirm Password (register only) */}
          {view === "register" && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Confirm Password <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                <input
                  id="auth-confirm-password"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="nayora-input w-full rounded-xl py-2.5 pr-10 pl-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((p) => !p)}
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>
          )}

          {/* Forgot password link (login only) */}
          {view === "login" && (
            <div className="text-right">
              <button
                type="button"
                onClick={() => switchView("forgot")}
                className="text-xs text-[var(--ny-accent-text)] hover:underline"
              >
                Forgot password?
              </button>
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
                  {view === "login" ? "Signing in..." : "Creating account..."}
                </span>
              </>
            ) : (
              <>
                <ArrowRight className="h-4 w-4" />
                <span>
                  {view === "login" ? "Sign In" : "Create Account"}
                </span>
              </>
            )}
          </button>
        </form>

        {/* Demo button (mobile) */}
        <div className="mt-5 lg:hidden">
          <p className="mb-2 text-center text-xs text-[var(--ny-text-muted)]">or</p>
          <button
            type="button"
            onClick={handleDemo}
            disabled={demoBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--ny-gold-text)] hover:opacity-90 disabled:opacity-60"
          >
            {demoBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>Try Demo Preview</span>
          </button>
        </div>

        <p className="mt-4 text-center text-xs text-[var(--ny-text-muted)]">
          {view === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => switchView("register")}
                className="font-semibold text-[var(--ny-accent-text)] hover:underline"
              >
                Create Account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => switchView("login")}
                className="font-semibold text-[var(--ny-accent-text)] hover:underline"
              >
                Sign In
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

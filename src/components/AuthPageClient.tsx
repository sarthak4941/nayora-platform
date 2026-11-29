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
  Play,
  ShieldCheck,
} from "lucide-react";
import { useSession } from "./SessionProvider";
import { NayoraLogo } from "./NayoraLogo";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function AuthPageClient({
  initialMode,
  nextPath,
  isAuthenticated,
  currentUserEmail,
}: {
  initialMode: "login" | "register";
  nextPath: string;
  isAuthenticated: boolean;
  currentUserEmail?: string;
}) {
  const router = useRouter();
  const { refreshSession, activateDemoAccount, logout } = useSession();

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/dashboard";

  const validateClient = (): boolean => {
    const errs: Record<string, string> = {};
    if (mode === "register" && displayName.trim().length < 2) {
      errs.displayName = "Please enter your full name (at least 2 characters).";
    }
    if (!email.trim() || !EMAIL_RE.test(email.trim())) {
      errs.email = "Please enter a valid email address (e.g., ananya@college.edu).";
    }
    if (!password) {
      errs.password = "Please enter your password.";
    } else if (mode === "register" && password.length < 8) {
      errs.password = "Password must be at least 8 characters long.";
    }
    if (mode === "register" && password !== confirmPassword) {
      errs.confirmPassword = "Passwords do not match.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");
    if (!validateClient()) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: mode,
          email: email.trim().toLowerCase(),
          password,
          confirmPassword: mode === "register" ? confirmPassword : undefined,
          displayName: mode === "register" ? displayName.trim() : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        profile?: unknown;
      };
      if (!res.ok || !data.ok) {
        setServerError(data.error || "Authentication could not be completed.");
        return;
      }

      await refreshSession();
      setSuccessMsg(
        mode === "register"
          ? "Account created! Redirecting to complete your student profile..."
          : "Signed in successfully. Opening your workspace..."
      );

      const destination =
        mode === "register"
          ? "/onboarding"
          : data.profile
            ? safeNext
            : "/onboarding";

      router.push(destination);
      router.refresh();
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
      setSuccessMsg("Signed in as Demo Student (Sarthak Patel). Redirecting...");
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
          You are already signed in
        </h1>
        <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
          Active session:{" "}
          <span className="font-medium text-[var(--ny-text)]">
            {currentUserEmail}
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ny-border)] pb-5">
          <NayoraLogo size="sm" />
          <div className="inline-flex rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setFieldErrors({});
                setServerError("");
                setSuccessMsg("");
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "login"
                  ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                  : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setFieldErrors({});
                setServerError("");
                setSuccessMsg("");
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

        <h1 className="mt-6 font-display text-2xl font-bold text-[var(--ny-text)]">
          {mode === "login"
            ? "Sign in to your NAYORA workspace"
            : "Create your free NAYORA student account"}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ny-text-muted)]">
          {mode === "login"
            ? "Access your saved opportunities, eligibility checks, and application checklists."
            : "One reusable profile across scholarships, internships, fellowships, and schemes."}
        </p>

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

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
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
                    ? "Sign In to Workspace"
                    : "Create Account & Continue"}
                </span>
              </>
            )}
          </button>
        </form>
      </div>

      <aside className="space-y-5 lg:col-span-5">
        <div className="nayora-panel rounded-2xl p-6">
          <span className="font-mono-code text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ny-gold-text)]">
            Quick Demo Exploration
          </span>
          <h2 className="mt-2 font-display text-lg font-bold text-[var(--ny-text)]">
            Explore with a Pre-Filled Indian Student Account
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ny-text-secondary)]">
            Sign in instantly as <strong>Sarthak Patel</strong> (3rd Year B.Tech
            CS, Government College of Engineering Pune, Maharashtra) to inspect
            live eligibility breakdowns, saved items, and document checklists.
          </p>
          <div className="mt-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3 py-2 font-mono-code text-[11px] text-[var(--ny-text-muted)]">
            <div>Email: aarav.sharma@nayora.demo</div>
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
            <span>Student Privacy & Security Guarantee</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--ny-text-muted)]">
            <li>
              • Passwords are salted and hashed server-side using{" "}
              <code className="text-[var(--ny-text-secondary)]">scrypt</code>;
              plain-text passwords are never stored.
            </li>
            <li>
              • Sessions use HTTP-only HMAC-signed cookies so tokens are never
              exposed to browser JavaScript.
            </li>
            <li>
              • Your profile, notes, saved items, documents, and checklists are
              isolated strictly to your account ID.
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

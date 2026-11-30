"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";
import { NayoraLogo } from "@/components/NayoraLogo";

type PageState = "loading" | "valid" | "invalid" | "expired" | "done";

export default function ResetPasswordPage() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [pageState, setPageState] = useState<PageState>("loading");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setPageState("invalid");
      return;
    }
    fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "validate", token }),
    })
      .then((r) => r.json())
      .then((data: { valid?: boolean; expired?: boolean }) => {
        if (data.expired) setPageState("expired");
        else if (data.valid) setPageState("valid");
        else setPageState("invalid");
      })
      .catch(() => setPageState("invalid"));
  }, [token]);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", token, newPassword, confirmPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not reset password.");
        return;
      }
      setPageState("done");
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="nayora-panel rounded-2xl p-8">
        <NayoraLogo className="mb-6 h-8 w-auto" />

        {pageState === "loading" && (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--ny-accent-text)]" />
            <p className="text-sm text-[var(--ny-text-muted)]">Verifying reset link…</p>
          </div>
        )}

        {pageState === "invalid" && (
          <div className="text-center">
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-[var(--ny-danger-text)]" />
            <h1 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Invalid Reset Link
            </h1>
            <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
              This password reset link is invalid or has already been used.
            </p>
            <Link
              href="/auth?mode=login"
              className="mt-6 inline-block text-sm font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              Back to Sign In
            </Link>
          </div>
        )}

        {pageState === "expired" && (
          <div className="text-center">
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-[var(--ny-gold-text)]" />
            <h1 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Link Expired
            </h1>
            <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
              This reset link has expired (valid for 1 hour). Please request a new one.
            </p>
            <Link
              href="/auth?mode=login"
              className="mt-6 inline-block text-sm font-semibold text-[var(--ny-accent-text)] hover:underline"
            >
              Request New Link
            </Link>
          </div>
        )}

        {pageState === "done" && (
          <div className="text-center">
            <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-[var(--ny-accent-text)]" />
            <h1 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Password Reset
            </h1>
            <p className="mt-2 text-sm text-[var(--ny-text-muted)]">
              Your password has been updated. You can now sign in with your new password.
            </p>
            <Link
              href="/auth?mode=login"
              className="nayora-btn-primary mt-6 inline-block rounded-xl px-5 py-2.5 text-sm"
            >
              Sign In
            </Link>
          </div>
        )}

        {pageState === "valid" && (
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Set New Password
            </h1>
            <p className="mt-1 text-sm text-[var(--ny-text-muted)]">
              Enter a new password for your account.
            </p>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3 text-xs text-[var(--ny-danger-text)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleReset} noValidate className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  New Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                  <input
                    id="new-password"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="nayora-input w-full rounded-xl py-2.5 pr-10 pl-9 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((p) => !p)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                >
                  Confirm Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                  <input
                    id="confirm-password"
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
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="nayora-btn-primary mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Updating password…</span>
                  </>
                ) : (
                  <span>Update Password</span>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

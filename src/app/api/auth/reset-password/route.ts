import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb, hashPasswordSync } from "@/lib/db";
import { getOtpProviderStatus } from "@/lib/otp-auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESET_EXPIRES_MS = 60 * 60 * 1000; // 1 hour

function getUserIdForEmail(email: string): string | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT id FROM users WHERE email = ? AND is_demo = 0`)
    .get(email.trim().toLowerCase());
  return row ? String(row.id) : null;
}

function createResetToken(userId: string): string {
  const db = getDb();
  // Invalidate old tokens for this user
  db.prepare(`DELETE FROM password_reset_tokens WHERE user_id = ?`).run(userId);
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + RESET_EXPIRES_MS).toISOString();
  db.prepare(
    `INSERT INTO password_reset_tokens (token, user_id, expires_at) VALUES (?, ?, ?)`
  ).run(token, userId, expiresAt);
  return token;
}

function consumeResetToken(
  token: string
): { userId: string } | { error: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT user_id, expires_at, used_at FROM password_reset_tokens WHERE token = ?`
    )
    .get(token);
  if (!row) return { error: "Reset link is invalid or has already been used." };
  if (row.used_at) return { error: "This reset link has already been used. Please request a new one." };
  if (new Date(String(row.expires_at)) < new Date()) {
    return { error: "This reset link has expired. Please request a new one." };
  }
  db.prepare(
    `UPDATE password_reset_tokens SET used_at = ? WHERE token = ?`
  ).run(new Date().toISOString(), token);
  return { userId: String(row.user_id) };
}

function applyNewPassword(userId: string, newPassword: string) {
  const db = getDb();
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(
    hashPasswordSync(newPassword),
    userId
  );
}

async function dispatchResetEmail(
  toEmail: string,
  resetToken: string
): Promise<{ ok: boolean; emailUnavailable?: boolean; error?: string }> {
  const providers = getOtpProviderStatus();
  if (!providers.emailConfigured) {
    return { ok: false, emailUnavailable: true };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, emailUnavailable: true };

  const { fromEmail } = (() => {
    const raw =
      process.env.NAYORA_EMAIL_FROM ||
      process.env.EMAIL_FROM ||
      "onboarding@resend.dev";
    return { fromEmail: raw.includes("@") ? raw : `NAYORA <${raw}>` };
  })();

  // In production, we don't expose the real reset link through a localhost URL.
  // The token is returned only via email; the app's /auth/reset page reads ?token=
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000";

  const resetLink = `${baseUrl}/auth/reset?token=${resetToken}`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: "Reset your NAYORA password",
        text: `You requested a password reset for your NAYORA account.\n\nClick the link below to set a new password (valid for 1 hour):\n${resetLink}\n\nIf you did not request this, ignore this email — your account is safe.`,
        html: `
          <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
            <h2 style="margin:0 0 8px;color:#1a1a1a;font-size:20px">Reset your NAYORA password</h2>
            <p style="margin:0 0 20px;color:#555;font-size:14px">Click the button below to set a new password. This link is valid for <strong>1 hour</strong>.</p>
            <a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Reset Password</a>
            <p style="margin:20px 0 0;font-size:12px;color:#888">If you did not request this, ignore this email — your account is safe. Never share this link.</p>
          </div>
        `.trim(),
      }),
    });
    if (!res.ok) return { ok: false, error: "Failed to send reset email." };
    return { ok: true };
  } catch {
    return { ok: false, error: "Email delivery failed. Please try again later." };
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: string;
      email?: string;
      token?: string;
      newPassword?: string;
      confirmPassword?: string;
    };

    // ── Request reset link ─────────────────────────────────────────────────
    if (body.action === "request") {
      const email = (body.email || "").trim().toLowerCase();
      if (!email || !EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }

      // Always respond with the same message to avoid enumeration
      const userId = getUserIdForEmail(email);
      if (userId) {
        const token = createResetToken(userId);
        const sent = await dispatchResetEmail(email, token);
        if (sent.emailUnavailable) {
          return NextResponse.json({ ok: false, emailUnavailable: true }, { status: 503 });
        }
        if (!sent.ok) {
          console.error("[NAYORA reset] dispatch failed:", sent.error);
          // Still return 200 to avoid leaking whether the email existed
        }
      }

      // Always return ok:true (don't reveal whether email is registered)
      return NextResponse.json({ ok: true });
    }

    // ── Validate token (for the reset form page to verify before showing form) ──
    if (body.action === "validate") {
      const token = (body.token || "").trim();
      if (!token) {
        return NextResponse.json({ valid: false, error: "No token provided." });
      }
      const db = getDb();
      const row = db
        .prepare(
          `SELECT expires_at, used_at FROM password_reset_tokens WHERE token = ?`
        )
        .get(token);
      if (!row || row.used_at) return NextResponse.json({ valid: false });
      if (new Date(String(row.expires_at)) < new Date()) {
        return NextResponse.json({ valid: false, expired: true });
      }
      return NextResponse.json({ valid: true });
    }

    // ── Apply new password ─────────────────────────────────────────────────
    if (body.action === "reset") {
      const token = (body.token || "").trim();
      const newPassword = body.newPassword || "";
      const confirmPassword = body.confirmPassword || "";

      if (!token) {
        return NextResponse.json(
          { error: "Invalid reset token." },
          { status: 400 }
        );
      }
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters." },
          { status: 400 }
        );
      }
      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: "Passwords do not match." },
          { status: 400 }
        );
      }

      const result = consumeResetToken(token);
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }

      applyNewPassword(result.userId, newPassword);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: "Unable to process request." },
      { status: 500 }
    );
  }
}

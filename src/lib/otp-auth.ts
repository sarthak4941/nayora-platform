import crypto from "node:crypto";
import type { StudentProfile, UserAccount } from "../types/index.ts";
import { getDb } from "./db.ts";
import {
  createVerifiedOtpUser,
  getProfileByUserId,
  getUserByEmail,
  getUserByPhone,
  markUserOtpVerified,
} from "./repository.ts";
import { DEMO_ACCOUNT_CREDENTIALS } from "./seed-data.ts";
import { pullUserWorkspaceFromTurso, pushUserWorkspaceToTurso } from "./turso.ts";

export type OtpChannel = "email" | "sms";
export type OtpIntent = "login" | "register";

export const OTP_EXPIRY_SECONDS = 600; // 10 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_DEST_WINDOW_MS = 15 * 60_000;
export const OTP_DEST_MAX_SENDS = 5;
export const OTP_IP_MAX_SENDS = 15;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const otpRateBuckets = new Map<string, number[]>();

export function clearOtpRateLimitsForTests(): void {
  otpRateBuckets.clear();
}

function consumeOtpBucket(
  bucketKey: string,
  limit: number,
  windowMs = OTP_DEST_WINDOW_MS,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  const cutoff = nowMs - windowMs;
  const active = (otpRateBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (active.length >= limit) {
    otpRateBuckets.set(bucketKey, active);
    const oldest = active[0] ?? nowMs;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
    };
  }
  active.push(nowMs);
  otpRateBuckets.set(bucketKey, active);
  return { allowed: true, retryAfterSeconds: 0 };
}

function getOtpHmacSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.OTP_HASH_SECRET?.trim() ||
    `${process.cwd()}::nayora-otp-hmac-key`
  );
}

export function generateNumericOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(
  challengeId: string,
  salt: string,
  code: string
): string {
  return crypto
    .createHmac("sha256", getOtpHmacSecret())
    .update(`${challengeId}:${salt}:${code}`)
    .digest("hex");
}

function timingSafeHexEquals(expectedHex: string, actualHex: string): boolean {
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(actualHex, "hex");
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function validateEmailAddress(
  rawEmail: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !EMAIL_RE.test(normalized)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (normalized === DEMO_ACCOUNT_CREDENTIALS.email) {
    return {
      ok: false,
      error:
        "The demonstration email cannot be used for real student verification. Use Demo Exploration or enter your own email.",
    };
  }
  return { ok: true, normalized };
}

export function validateMobileNumber(
  rawPhone: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  const stripped = rawPhone.trim().replace(/[\s()-]+/g, "");
  if (!stripped.startsWith("+")) {
    return {
      ok: false,
      error:
        "Include your country code starting with + (for example, +919876543210).",
    };
  }
  const digits = stripped.slice(1);
  if (!/^\d{8,15}$/.test(digits)) {
    return {
      ok: false,
      error: "Please enter a valid mobile number with country code (e.g., +919876543210).",
    };
  }
  if (stripped.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(stripped)) {
    return {
      ok: false,
      error: "Please enter a valid 10-digit Indian mobile number after +91.",
    };
  }
  return { ok: true, normalized: stripped };
}

export function getOtpProviderStatus(): {
  emailConfigured: boolean;
  smsConfigured: boolean;
  smsMode: "twilio_verify" | "twilio_sms" | "unconfigured";
} {
  const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  const fromNum = process.env.TWILIO_FROM_NUMBER?.trim();
  const smsMode: "twilio_verify" | "twilio_sms" | "unconfigured" =
    sid && token && verifySid
      ? "twilio_verify"
      : sid && token && fromNum
        ? "twilio_sms"
        : "unconfigured";

  return {
    emailConfigured,
    smsConfigured: smsMode !== "unconfigured",
    smsMode,
  };
}

export interface RequestOtpResult {
  ok: boolean;
  challengeId?: string;
  cooldownSeconds?: number;
  expiresInSeconds?: number;
  missingCredentials?: boolean;
  requiredEnv?: string[];
  error?: string;
  httpStatus?: number;
}

export interface VerifyOtpResult {
  ok: boolean;
  user?: UserAccount;
  profile?: StudentProfile | null;
  isNewAccount?: boolean;
  error?: string;
  httpStatus?: number;
}

function getActiveCooldownRemainingSeconds(
  channel: OtpChannel,
  destination: string,
  nowMs: number
): number {
  const db = getDb();
  const latest = db
    .prepare(
      `SELECT resend_available_at FROM auth_otp_challenges
       WHERE channel = ? AND destination = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(channel, destination) as { resend_available_at?: string } | undefined;
  if (!latest?.resend_available_at) return 0;
  const resendAtMs = new Date(latest.resend_available_at).getTime();
  if (Number.isNaN(resendAtMs) || resendAtMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((resendAtMs - nowMs) / 1000));
}

async function dispatchEmailViaResend(params: {
  toEmail: string;
  otpCode: string;
  intent: OtpIntent;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.NAYORA_EMAIL_FROM?.trim() ||
    "NAYORA Verification <onboarding@resend.dev>";

  if (!apiKey) {
    return { ok: false, error: "RESEND_API_KEY is not configured." };
  }

  const actionText =
    params.intent === "register" ? "complete your NAYORA registration" : "sign in to NAYORA";
  const subject = `Your NAYORA verification code: ${params.otpCode}`;
  const textBody = [
    "Welcome to NAYORA — Your next opportunity starts here.",
    "",
    `Use this one-time verification code to ${actionText}:`,
    "",
    `    ${params.otpCode}`,
    "",
    "This code expires in 10 minutes and can only be used once.",
    "If you did not request this code, you can safely ignore this email.",
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.toEmail],
      subject,
      text: textBody,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    console.error(`[NAYORA Auth] resend_email_failed status=${res.status}`);
    return {
      ok: false,
      error: "Unable to send verification email right now. Please check email settings or try again.",
    };
  }
  return { ok: true };
}

async function dispatchSmsViaTwilio(params: {
  toPhone: string;
  otpCode?: string;
  intent: OtpIntent;
}): Promise<{ ok: boolean; providerMode?: "twilio_verify" | "twilio_sms"; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim();

  if (!sid || !token || (!verifySid && !fromNumber)) {
    return { ok: false, error: "Twilio SMS credentials are not configured." };
  }

  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;

  if (verifySid) {
    const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifySid)}/Verifications`;
    const form = new URLSearchParams({ To: params.toPhone, Channel: "sms" });
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.error(`[NAYORA Auth] twilio_verify_send_failed status=${res.status}`);
      return {
        ok: false,
        error: "Unable to deliver SMS verification code right now. Please verify your number or try again.",
      };
    }
    return { ok: true, providerMode: "twilio_verify" };
  }

  const actionText =
    params.intent === "register" ? "create your NAYORA account" : "sign in to NAYORA";
  const body = `NAYORA verification code: ${params.otpCode}. Enter it within 10 minutes to ${actionText}. Never share this code.`;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const form = new URLSearchParams({
    To: params.toPhone,
    From: fromNumber!,
    Body: body,
  });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    console.error(`[NAYORA Auth] twilio_sms_send_failed status=${res.status}`);
    return {
      ok: false,
      error: "Unable to deliver SMS verification code right now. Please verify your number or try again.",
    };
  }
  return { ok: true, providerMode: "twilio_sms" };
}

async function verifyCodeViaTwilioVerify(params: {
  toPhone: string;
  code: string;
}): Promise<{ approved: boolean; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();

  if (!sid || !token || !verifySid) {
    return { approved: false, error: "SMS verification provider is not configured." };
  }

  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
  const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifySid)}/VerificationCheck`;
  const form = new URLSearchParams({ To: params.toPhone, Code: params.code });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    console.error(`[NAYORA Auth] twilio_verify_check_failed status=${res.status}`);
    return { approved: false };
  }
  const data = (await res.json()) as { status?: string; valid?: boolean };
  return { approved: data.status === "approved" || data.valid === true };
}

export async function requestEmailOtp(params: {
  email: string;
  intent: OtpIntent;
  displayName?: string;
  clientIp?: string;
}): Promise<RequestOtpResult> {
  const emailCheck = validateEmailAddress(params.email);
  if (!emailCheck.ok) {
    return { ok: false, error: emailCheck.error, httpStatus: 400 };
  }
  const normalizedEmail = emailCheck.normalized;

  if (params.intent === "register" && (params.displayName?.trim().length ?? 0) < 2) {
    return {
      ok: false,
      error: "Please enter your full name (at least 2 characters).",
      httpStatus: 400,
    };
  }

  await pullUserWorkspaceFromTurso({ email: normalizedEmail });
  const existing = getUserByEmail(normalizedEmail);
  if (params.intent === "register" && existing) {
    return {
      ok: false,
      error: "An account with this email already exists. Switch to Login to verify and sign in.",
      httpStatus: 409,
    };
  }
  if (params.intent === "login" && !existing) {
    return {
      ok: false,
      error: "No NAYORA account was found for that email. Switch to Create Account to sign up.",
      httpStatus: 404,
    };
  }

  const status = getOtpProviderStatus();
  if (!status.emailConfigured) {
    return {
      ok: false,
      httpStatus: 503,
      missingCredentials: true,
      requiredEnv: ["RESEND_API_KEY", "NAYORA_EMAIL_FROM"],
      error:
        "Email verification is temporarily unavailable because email delivery is not configured yet on the server.",
    };
  }

  const nowMs = Date.now();
  const cooldownRemaining = getActiveCooldownRemainingSeconds(
    "email",
    normalizedEmail,
    nowMs
  );
  if (cooldownRemaining > 0) {
    return {
      ok: false,
      httpStatus: 429,
      cooldownSeconds: cooldownRemaining,
      error: `Please wait ${cooldownRemaining} seconds before requesting another email code.`,
    };
  }

  const destLimit = consumeOtpBucket(
    `otp:send:email:${normalizedEmail}`,
    OTP_DEST_MAX_SENDS,
    OTP_DEST_WINDOW_MS,
    nowMs
  );
  if (!destLimit.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      cooldownSeconds: destLimit.retryAfterSeconds,
      error: `Too many verification requests for this email. Please wait ${destLimit.retryAfterSeconds} seconds.`,
    };
  }

  if (params.clientIp) {
    const ipLimit = consumeOtpBucket(
      `otp:send:ip:${params.clientIp}`,
      OTP_IP_MAX_SENDS,
      OTP_DEST_WINDOW_MS,
      nowMs
    );
    if (!ipLimit.allowed) {
      return {
        ok: false,
        httpStatus: 429,
        cooldownSeconds: ipLimit.retryAfterSeconds,
        error: `Too many requests from your connection. Please wait ${ipLimit.retryAfterSeconds} seconds.`,
      };
    }
  }

  const challengeId = `otp-${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString("hex");
  const code = generateNumericOtp();
  const codeHash = hashOtpCode(challengeId, salt, code);

  const delivery = await dispatchEmailViaResend({
    toEmail: normalizedEmail,
    otpCode: code,
    intent: params.intent,
  });

  if (!delivery.ok) {
    return {
      ok: false,
      httpStatus: 502,
      error: delivery.error || "Failed to send verification email.",
    };
  }

  const db = getDb();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + OTP_EXPIRY_SECONDS * 1000).toISOString();
  const resendIso = new Date(nowMs + OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();

  db.prepare(
    `INSERT INTO auth_otp_challenges (
      id, channel, intent, destination, code_hash, salt,
      pending_display_name, pending_email, provider_sid, attempts,
      max_attempts, expires_at, resend_available_at, consumed_at, created_at
    ) VALUES (?, 'email', ?, ?, ?, ?, ?, '', 'resend', 0, ?, ?, ?, NULL, ?)`
  ).run(
    challengeId,
    params.intent,
    normalizedEmail,
    codeHash,
    salt,
    params.displayName?.trim() || "",
    OTP_MAX_ATTEMPTS,
    expiresIso,
    resendIso,
    nowIso
  );

  console.info(
    `[NAYORA Auth] email_otp_dispatched intent=${params.intent} challenge=${challengeId}`
  );

  return {
    ok: true,
    challengeId,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    expiresInSeconds: OTP_EXPIRY_SECONDS,
  };
}

export async function requestSmsOtp(params: {
  phone: string;
  intent: OtpIntent;
  displayName?: string;
  optionalEmail?: string;
  clientIp?: string;
}): Promise<RequestOtpResult> {
  const phoneCheck = validateMobileNumber(params.phone);
  if (!phoneCheck.ok) {
    return { ok: false, error: phoneCheck.error, httpStatus: 400 };
  }
  const normalizedPhone = phoneCheck.normalized;

  let cleanOptionalEmail = "";
  if (params.intent === "register") {
    if ((params.displayName?.trim().length ?? 0) < 2) {
      return {
        ok: false,
        error: "Please enter your full name (at least 2 characters).",
        httpStatus: 400,
      };
    }
    if (params.optionalEmail?.trim()) {
      const emailCheck = validateEmailAddress(params.optionalEmail);
      if (!emailCheck.ok) {
        return { ok: false, error: emailCheck.error, httpStatus: 400 };
      }
      cleanOptionalEmail = emailCheck.normalized;
      await pullUserWorkspaceFromTurso({ email: cleanOptionalEmail });
      if (getUserByEmail(cleanOptionalEmail)) {
        return {
          ok: false,
          error: "An account with that email already exists. Try signing in instead.",
          httpStatus: 409,
        };
      }
    }
  }

  await pullUserWorkspaceFromTurso({ phone: normalizedPhone });
  const existing = getUserByPhone(normalizedPhone);
  if (params.intent === "register" && existing) {
    return {
      ok: false,
      error: "An account with this mobile number already exists. Switch to Login to sign in.",
      httpStatus: 409,
    };
  }
  if (params.intent === "login" && !existing) {
    return {
      ok: false,
      error: "No NAYORA account was found for that mobile number. Switch to Create Account to sign up.",
      httpStatus: 404,
    };
  }

  const status = getOtpProviderStatus();
  if (!status.smsConfigured) {
    return {
      ok: false,
      httpStatus: 503,
      missingCredentials: true,
      requiredEnv: [
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_VERIFY_SERVICE_SID (or TWILIO_FROM_NUMBER)",
      ],
      error:
        "Mobile SMS verification is temporarily unavailable because SMS delivery is not configured yet on the server.",
    };
  }

  const nowMs = Date.now();
  const cooldownRemaining = getActiveCooldownRemainingSeconds(
    "sms",
    normalizedPhone,
    nowMs
  );
  if (cooldownRemaining > 0) {
    return {
      ok: false,
      httpStatus: 429,
      cooldownSeconds: cooldownRemaining,
      error: `Please wait ${cooldownRemaining} seconds before requesting another SMS code.`,
    };
  }

  const destLimit = consumeOtpBucket(
    `otp:send:sms:${normalizedPhone}`,
    OTP_DEST_MAX_SENDS,
    OTP_DEST_WINDOW_MS,
    nowMs
  );
  if (!destLimit.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      cooldownSeconds: destLimit.retryAfterSeconds,
      error: `Too many SMS requests for this number. Please wait ${destLimit.retryAfterSeconds} seconds.`,
    };
  }

  if (params.clientIp) {
    const ipLimit = consumeOtpBucket(
      `otp:send:ip:${params.clientIp}`,
      OTP_IP_MAX_SENDS,
      OTP_DEST_WINDOW_MS,
      nowMs
    );
    if (!ipLimit.allowed) {
      return {
        ok: false,
        httpStatus: 429,
        cooldownSeconds: ipLimit.retryAfterSeconds,
        error: `Too many requests from your connection. Please wait ${ipLimit.retryAfterSeconds} seconds.`,
      };
    }
  }

  const challengeId = `otp-${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString("hex");
  const code = status.smsMode === "twilio_sms" ? generateNumericOtp() : undefined;
  const codeHash = code
    ? hashOtpCode(challengeId, salt, code)
    : "twilio_verify_remote";

  const delivery = await dispatchSmsViaTwilio({
    toPhone: normalizedPhone,
    otpCode: code,
    intent: params.intent,
  });

  if (!delivery.ok) {
    return {
      ok: false,
      httpStatus: 502,
      error: delivery.error || "Failed to send SMS verification code.",
    };
  }

  const db = getDb();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + OTP_EXPIRY_SECONDS * 1000).toISOString();
  const resendIso = new Date(nowMs + OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString();

  db.prepare(
    `INSERT INTO auth_otp_challenges (
      id, channel, intent, destination, code_hash, salt,
      pending_display_name, pending_email, provider_sid, attempts,
      max_attempts, expires_at, resend_available_at, consumed_at, created_at
    ) VALUES (?, 'sms', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, ?)`
  ).run(
    challengeId,
    params.intent,
    normalizedPhone,
    codeHash,
    salt,
    params.displayName?.trim() || "",
    cleanOptionalEmail,
    delivery.providerMode || status.smsMode,
    OTP_MAX_ATTEMPTS,
    expiresIso,
    resendIso,
    nowIso
  );

  console.info(
    `[NAYORA Auth] sms_otp_dispatched intent=${params.intent} mode=${
      delivery.providerMode || status.smsMode
    } challenge=${challengeId}`
  );

  return {
    ok: true,
    challengeId,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    expiresInSeconds: OTP_EXPIRY_SECONDS,
  };
}

export async function verifyOtpChallenge(params: {
  challengeId: string;
  channel: OtpChannel;
  destination: string;
  code: string;
  clientIp?: string;
}): Promise<VerifyOtpResult> {
  const cleanCode = params.code.trim();
  if (!/^\d{4,8}$/.test(cleanCode)) {
    return {
      ok: false,
      httpStatus: 400,
      error: "Please enter the numeric verification code sent to you.",
    };
  }

  let normalizedDest = "";
  if (params.channel === "email") {
    const check = validateEmailAddress(params.destination);
    if (!check.ok) return { ok: false, httpStatus: 400, error: check.error };
    normalizedDest = check.normalized;
  } else {
    const check = validateMobileNumber(params.destination);
    if (!check.ok) return { ok: false, httpStatus: 400, error: check.error };
    normalizedDest = check.normalized;
  }

  const ipCheck = params.clientIp
    ? consumeOtpBucket(`otp:verify:ip:${params.clientIp}`, 30, 15 * 60_000)
    : { allowed: true, retryAfterSeconds: 0 };
  if (!ipCheck.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      error: `Too many verification attempts. Please wait ${ipCheck.retryAfterSeconds} seconds.`,
    };
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM auth_otp_challenges
       WHERE id = ? AND channel = ? AND destination = ?`
    )
    .get(params.challengeId.trim(), params.channel, normalizedDest) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    return {
      ok: false,
      httpStatus: 400,
      error: "Verification session not found. Request a fresh verification code.",
    };
  }

  if (row.consumed_at) {
    return {
      ok: false,
      httpStatus: 400,
      error: "This verification code has already been used. Request a new one.",
    };
  }

  const attempts = Number(row.attempts ?? 0);
  const maxAttempts = Number(row.max_attempts ?? OTP_MAX_ATTEMPTS);
  if (attempts >= maxAttempts) {
    return {
      ok: false,
      httpStatus: 429,
      error:
        "Too many incorrect attempts for this code. Please request a fresh verification code.",
    };
  }

  const expiresMs = new Date(String(row.expires_at)).getTime();
  if (Number.isNaN(expiresMs) || Date.now() > expiresMs) {
    return {
      ok: false,
      httpStatus: 400,
      error: "Verification code expired. Please request a new code.",
    };
  }

  const providerSid = String(row.provider_sid || "");
  let verified = false;
  if (providerSid === "twilio_verify") {
    const remote = await verifyCodeViaTwilioVerify({
      toPhone: normalizedDest,
      code: cleanCode,
    });
    verified = remote.approved;
  } else {
    const candidateHash = hashOtpCode(
      String(row.id),
      String(row.salt),
      cleanCode
    );
    verified = timingSafeHexEquals(String(row.code_hash), candidateHash);
  }

  if (!verified) {
    const nextAttempts = attempts + 1;
    db.prepare(`UPDATE auth_otp_challenges SET attempts = ? WHERE id = ?`).run(
      nextAttempts,
      String(row.id)
    );
    const remaining = Math.max(0, maxAttempts - nextAttempts);
    console.warn(
      `[NAYORA Auth] otp_verify_failed channel=${params.channel} remaining_attempts=${remaining}`
    );
    return {
      ok: false,
      httpStatus: 401,
      error:
        remaining > 0
          ? `Incorrect verification code. ${remaining} attempt${
              remaining === 1 ? "" : "s"
            } remaining.`
          : "Verification locked due to too many incorrect attempts. Please request a new code.",
    };
  }

  const nowIso = new Date().toISOString();
  const consumeRes = db
    .prepare(
      `UPDATE auth_otp_challenges
       SET consumed_at = ?, attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL`
    )
    .run(nowIso, String(row.id));

  if (Number(consumeRes.changes) === 0) {
    return {
      ok: false,
      httpStatus: 400,
      error: "This verification code was already used. Request a new code.",
    };
  }

  const intent = String(row.intent) as OtpIntent;
  let user: UserAccount | null = null;
  let isNewAccount = false;

  if (intent === "register") {
    try {
      user = createVerifiedOtpUser({
        email:
          params.channel === "email"
            ? normalizedDest
            : String(row.pending_email || "") || null,
        phone: params.channel === "sms" ? normalizedDest : null,
        displayName: String(row.pending_display_name || ""),
        verifiedChannel: params.channel,
      });
      isNewAccount = true;
    } catch (err) {
      if (err instanceof Error && (err.message === "EMAIL_EXISTS" || err.message === "PHONE_EXISTS")) {
        return {
          ok: false,
          httpStatus: 409,
          error: "An account with this contact already exists. Please use Login instead.",
        };
      }
      throw err;
    }
  } else {
    if (params.channel === "email") {
      await pullUserWorkspaceFromTurso({ email: normalizedDest });
      const found = getUserByEmail(normalizedDest);
      if (found) user = markUserOtpVerified(found.id, "email");
    } else {
      await pullUserWorkspaceFromTurso({ phone: normalizedDest });
      const found = getUserByPhone(normalizedDest);
      if (found) user = markUserOtpVerified(found.id, "sms");
    }
    if (!user) {
      return {
        ok: false,
        httpStatus: 404,
        error: "Account no longer exists. Switch to Create Account to sign up.",
      };
    }
  }

  await pushUserWorkspaceToTurso(user.id);
  const profile = getProfileByUserId(user.id);

  console.info(
    `[NAYORA Auth] otp_verified channel=${params.channel} intent=${intent} newAccount=${isNewAccount}`
  );

  return {
    ok: true,
    user,
    profile,
    isNewAccount,
  };
}

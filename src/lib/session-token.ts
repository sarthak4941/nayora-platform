import crypto from "node:crypto";

const globalSecretHolder = globalThis as unknown as {
  __nayoraEphemeralSecret?: string;
  __nayoraSecretWarned?: boolean;
};

export function isSessionSecretConfigured(): boolean {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return Boolean(envSecret && envSecret.length >= 16);
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (
    process.env.NODE_ENV === "production" &&
    !globalSecretHolder.__nayoraSecretWarned
  ) {
    globalSecretHolder.__nayoraSecretWarned = true;
    console.warn(
      "[NAYORA] SESSION_SECRET is missing or shorter than 16 characters in production. Set a strong SESSION_SECRET environment variable for secure session signing."
    );
  }
  if (!globalSecretHolder.__nayoraEphemeralSecret) {
    globalSecretHolder.__nayoraEphemeralSecret = crypto
      .createHash("sha256")
      .update(process.cwd() + "::nayora-local-dev-session-secret")
      .digest("hex");
  }
  return globalSecretHolder.__nayoraEphemeralSecret;
}

export function signSessionToken(userId: string): string {
  const issuedAt = Date.now().toString(36);
  const payload = `${userId}.${issuedAt}`;
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, issuedAt, sig] = parts;
  if (!userId || !issuedAt || !sig) return null;
  const payload = `${userId}.${issuedAt}`;
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return userId;
}

/**
 * Mints a short-lived HMAC-signed access token bound to a specific document ID,
 * owning user ID, and expiration timestamp so private document previews/downloads
 * cannot be forged or shared publicly.
 */
export function signDocumentAccessToken(
  documentId: string,
  userId: string,
  ttlSeconds = 300
): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + Math.max(30, ttlSeconds);
  const payload = `doc:${documentId}:${userId}:${exp}`;
  const token = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return { token, exp };
}

export function verifyDocumentAccessToken(
  documentId: string,
  userId: string,
  token: string | null | undefined,
  expRaw: string | number | null | undefined
): boolean {
  if (!token || !expRaw) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `doc:${documentId}:${userId}:${exp}`;
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(token);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

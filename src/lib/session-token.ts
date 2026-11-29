import crypto from "node:crypto";

const globalSecretHolder = globalThis as unknown as {
  __nayoraEphemeralSecret?: string;
};

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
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

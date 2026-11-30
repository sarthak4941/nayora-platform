import { cookies } from "next/headers";
import { getDb } from "./db.ts";
import { signSessionToken, verifySessionToken } from "./session-token.ts";
import { pullUserWorkspaceFromTurso } from "./turso.ts";
import type { UserAccount } from "../types/index.ts";

export { signSessionToken, verifySessionToken };

export const SESSION_COOKIE_NAME = "nayora_session";

function isEmailInAdminAllowlist(email: string): boolean {
  const raw = process.env.NAYORA_ADMIN_EMAILS?.trim();
  if (!raw) return false;
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export function mapUserRow(row: Record<string, unknown>): UserAccount {
  const email = String(row.email);
  const dbRole = row.role === "admin" ? "admin" : "student";
  return {
    id: String(row.id),
    email,
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: dbRole === "admin" || isEmailInAdminAllowlist(email) ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export async function getSessionUser(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const userId = verifySessionToken(token);
  if (!userId) return null;

  const db = getDb();
  let row = db
    .prepare(
      `SELECT id, email, phone, display_name, is_demo, email_verified_at, phone_verified_at, role, created_at FROM users WHERE id = ?`
    )
    .get(userId);
  if (!row) {
    const pulled = await pullUserWorkspaceFromTurso({ userId });
    if (pulled.found) {
      row = db
        .prepare(
          `SELECT id, email, phone, display_name, is_demo, email_verified_at, phone_verified_at, role, created_at FROM users WHERE id = ?`
        )
        .get(userId);
    }
  }
  if (!row) return null;
  return mapUserRow(row);
}

export async function requireAdminUser(): Promise<UserAccount | null> {
  const user = await getSessionUser();
  if (!user || user.isDemo || user.role !== "admin") return null;
  return user;
}

/**
 * Only mark cookies Secure when actually served over HTTPS (e.g., behind TLS proxy).
 * Setting Secure=true unconditionally under NODE_ENV=production breaks sign-in on
 * local `next start` HTTP (http://localhost or http://127.0.0.1) in Safari/WebKit.
 */
export function getSessionCookieOptions(request?: Request) {
  let isHttps = false;
  if (request) {
    const forwardedProto = request.headers.get("x-forwarded-proto");
    if (forwardedProto) {
      isHttps = forwardedProto.split(",")[0].trim().toLowerCase() === "https";
    } else {
      try {
        isHttps = new URL(request.url).protocol === "https:";
      } catch {
        isHttps = false;
      }
    }
  }

  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

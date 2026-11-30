import { NextResponse } from "next/server";
import {
  getSessionCookieOptions,
  getSessionUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import {
  authenticateUser,
  createUserAccount,
  getDemoUserAccount,
  getProfileByUserId,
} from "@/lib/repository";
import { pullUserWorkspaceFromTurso } from "@/lib/turso";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Simple in-memory login rate limiter: max 10 attempts per IP per 15 minutes
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function checkLoginRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

function resetLoginRateLimit(ip: string) {
  loginAttempts.delete(ip);
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "local";
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null, profile: null });
  }
  const profile = getProfileByUserId(user.id);
  return NextResponse.json({ user, profile });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
      displayName?: string;
    };

    const action = body.action;
    const cookieOpts = getSessionCookieOptions(request);
    const clientIp = getClientIp(request);

    // ── Logout ────────────────────────────────────────────────────────────
    if (action === "logout") {
      const response = NextResponse.json({ ok: true, user: null, profile: null });
      response.cookies.set(SESSION_COOKIE_NAME, "", { ...cookieOpts, maxAge: 0 });
      return response;
    }

    // ── Demo ──────────────────────────────────────────────────────────────
    if (action === "demo") {
      const user = getDemoUserAccount();
      const profile = getProfileByUserId(user.id);
      const response = NextResponse.json({ ok: true, user, profile });
      response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(user.id), cookieOpts);
      return response;
    }

    // ── Register ──────────────────────────────────────────────────────────
    if (action === "register") {
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";
      const displayName = (body.displayName || "").trim();

      if (!email || !EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      if (displayName.length < 2) {
        return NextResponse.json(
          { error: "Please enter your full name." },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters." },
          { status: 400 }
        );
      }

      let user;
      try {
        user = createUserAccount(email, password, displayName);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "EMAIL_EXISTS") {
          return NextResponse.json(
            {
              error:
                "An account with this email already exists. Please sign in or use a different email.",
            },
            { status: 409 }
          );
        }
        throw err;
      }

      const profile = getProfileByUserId(user.id);
      const response = NextResponse.json({ ok: true, user, profile: profile ?? null });
      response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(user.id), cookieOpts);
      return response;
    }

    // ── Login ─────────────────────────────────────────────────────────────
    if (action === "login") {
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";

      if (!email || !EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      if (!password) {
        return NextResponse.json(
          { error: "Please enter your password." },
          { status: 400 }
        );
      }

      const rateCheck = checkLoginRateLimit(clientIp);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            error: `Too many login attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
          },
          { status: 429 }
        );
      }

      await pullUserWorkspaceFromTurso({ email });
      const user = authenticateUser(email, password);
      if (!user) {
        return NextResponse.json(
          { error: "Incorrect email or password. Please check and try again." },
          { status: 401 }
        );
      }

      resetLoginRateLimit(clientIp);
      const profile = getProfileByUserId(user.id);
      const response = NextResponse.json({ ok: true, user, profile });
      response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(user.id), cookieOpts);
      return response;
    }

    return NextResponse.json({ error: "Unsupported auth action." }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: "Unable to process authentication request." },
      { status: 500 }
    );
  }
}

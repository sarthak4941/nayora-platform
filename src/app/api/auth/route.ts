import { NextResponse } from "next/server";
import {
  getSessionCookieOptions,
  getSessionUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import {
  getOtpProviderStatus,
  requestEmailOtp,
  requestSmsOtp,
  verifyOtpChallenge,
  type OtpIntent,
} from "@/lib/otp-auth";
import {
  authenticateUser,
  createUserAccount,
  getDemoUserAccount,
  getProfileByUserId,
} from "@/lib/repository";
import {
  pullUserWorkspaceFromTurso,
  pushUserWorkspaceToTurso,
} from "@/lib/turso";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "local";
}

export async function GET() {
  const user = await getSessionUser();
  const providers = getOtpProviderStatus();
  if (!user) {
    return NextResponse.json({
      user: null,
      profile: null,
      otpCapabilities: {
        emailAvailable: providers.emailConfigured,
        smsAvailable: providers.smsConfigured,
      },
    });
  }
  const profile = getProfileByUserId(user.id);
  return NextResponse.json({
    user,
    profile,
    otpCapabilities: {
      emailAvailable: providers.emailConfigured,
      smsAvailable: providers.smsConfigured,
    },
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: string;
      intent?: OtpIntent;
      email?: string;
      phone?: string;
      code?: string;
      challengeId?: string;
      password?: string;
      confirmPassword?: string;
      displayName?: string;
    };

    const action = body.action;
    const cookieOpts = getSessionCookieOptions(request);
    const clientIp = getClientIp(request);

    if (action === "logout") {
      const response = NextResponse.json({
        ok: true,
        user: null,
        profile: null,
      });
      response.cookies.set(SESSION_COOKIE_NAME, "", {
        ...cookieOpts,
        maxAge: 0,
      });
      return response;
    }

    if (action === "demo") {
      const user = getDemoUserAccount();
      const profile = getProfileByUserId(user.id);
      const response = NextResponse.json({ ok: true, user, profile });
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(user.id),
        cookieOpts
      );
      return response;
    }

    if (action === "request_email_otp") {
      const intent: OtpIntent = body.intent === "register" ? "register" : "login";
      const res = await requestEmailOtp({
        email: body.email || "",
        intent,
        displayName: body.displayName,
        clientIp,
      });
      if (!res.ok) {
        return NextResponse.json(
          {
            error: res.error,
            cooldownSeconds: res.cooldownSeconds,
            missingCredentials: res.missingCredentials,
          },
          { status: res.httpStatus ?? 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        challengeId: res.challengeId,
        cooldownSeconds: res.cooldownSeconds,
        expiresInSeconds: res.expiresInSeconds,
      });
    }

    if (action === "verify_email_otp") {
      const res = await verifyOtpChallenge({
        challengeId: body.challengeId || "",
        channel: "email",
        destination: body.email || "",
        code: body.code || "",
        clientIp,
      });
      if (!res.ok || !res.user) {
        return NextResponse.json(
          { error: res.error || "Unable to verify email code." },
          { status: res.httpStatus ?? 400 }
        );
      }
      const response = NextResponse.json({
        ok: true,
        user: res.user,
        profile: res.profile ?? null,
        isNewAccount: Boolean(res.isNewAccount),
      });
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(res.user.id),
        cookieOpts
      );
      return response;
    }

    if (action === "request_sms_otp") {
      const intent: OtpIntent = body.intent === "register" ? "register" : "login";
      const res = await requestSmsOtp({
        phone: body.phone || "",
        intent,
        displayName: body.displayName,
        optionalEmail: body.email,
        clientIp,
      });
      if (!res.ok) {
        return NextResponse.json(
          {
            error: res.error,
            cooldownSeconds: res.cooldownSeconds,
            missingCredentials: res.missingCredentials,
          },
          { status: res.httpStatus ?? 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        challengeId: res.challengeId,
        cooldownSeconds: res.cooldownSeconds,
        expiresInSeconds: res.expiresInSeconds,
      });
    }

    if (action === "verify_sms_otp") {
      const res = await verifyOtpChallenge({
        challengeId: body.challengeId || "",
        channel: "sms",
        destination: body.phone || "",
        code: body.code || "",
        clientIp,
      });
      if (!res.ok || !res.user) {
        return NextResponse.json(
          { error: res.error || "Unable to verify SMS code." },
          { status: res.httpStatus ?? 400 }
        );
      }
      const response = NextResponse.json({
        ok: true,
        user: res.user,
        profile: res.profile ?? null,
        isNewAccount: Boolean(res.isNewAccount),
      });
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(res.user.id),
        cookieOpts
      );
      return response;
    }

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
      await pullUserWorkspaceFromTurso({ email });
      const user = authenticateUser(email, password);
      if (!user) {
        return NextResponse.json(
          { error: "Incorrect email or password. Please check and try again." },
          { status: 401 }
        );
      }
      const profile = getProfileByUserId(user.id);
      const response = NextResponse.json({ ok: true, user, profile });
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(user.id),
        cookieOpts
      );
      return response;
    }

    if (action === "register") {
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";
      const confirmPassword = body.confirmPassword;
      const displayName = (body.displayName || "").trim();

      if (!displayName || displayName.length < 2) {
        return NextResponse.json(
          { error: "Please enter your full name (at least 2 characters)." },
          { status: 400 }
        );
      }
      if (!email || !EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters long." },
          { status: 400 }
        );
      }
      if (confirmPassword !== undefined && password !== confirmPassword) {
        return NextResponse.json(
          { error: "Passwords do not match." },
          { status: 400 }
        );
      }

      try {
        await pullUserWorkspaceFromTurso({ email });
        const user = createUserAccount(email, password, displayName);
        await pushUserWorkspaceToTurso(user.id);
        const response = NextResponse.json({ ok: true, user, profile: null });
        response.cookies.set(
          SESSION_COOKIE_NAME,
          signSessionToken(user.id),
          cookieOpts
        );
        return response;
      } catch (err) {
        if (err instanceof Error && err.message === "EMAIL_EXISTS") {
          return NextResponse.json(
            {
              error:
                "An account with that email already exists. Try signing in instead.",
            },
            { status: 409 }
          );
        }
        throw err;
      }
    }

    return NextResponse.json(
      { error: "Unsupported auth action." },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to process authentication request." },
      { status: 500 }
    );
  }
}

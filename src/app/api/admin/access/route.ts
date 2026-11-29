import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { promoteUserRole } from "@/lib/repository";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Please sign in before requesting admin access." },
      { status: 401 }
    );
  }

  const configuredKey = process.env.ADMIN_ACCESS_KEY?.trim();
  if (!configuredKey) {
    return NextResponse.json(
      {
        error:
          "ADMIN_ACCESS_KEY is not configured on the server. Add your email to NAYORA_ADMIN_EMAILS or set ADMIN_ACCESS_KEY.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as { accessKey?: string };
    const supplied = (body.accessKey || "").trim();
    const a = Buffer.from(supplied);
    const b = Buffer.from(configuredKey);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json(
        { error: "Invalid admin access key." },
        { status: 403 }
      );
    }

    promoteUserRole(user.id, "admin");
    return NextResponse.json({
      ok: true,
      role: "admin",
      message: "Admin privileges enabled for your account.",
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}

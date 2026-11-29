import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { syncAllEnabledSources } from "@/lib/ingestion";
import { pullCatalogFromTursoToLocalSqlite } from "@/lib/turso";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const CRON_SCHEDULE_EXPRESSION = "0 6 * * *";

function isValidCronAuth(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const supplied = authHeader.slice(7).trim();
  const a = Buffer.from(supplied);
  const b = Buffer.from(cronSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleCronIngest(request: Request) {
  const cronAuthorized = isValidCronAuth(request);
  const admin = cronAuthorized ? null : await requireAdminUser();
  if (!cronAuthorized && !admin) {
    return NextResponse.json(
      {
        error:
          "Unauthorized cron trigger. Configure CRON_SECRET on Vercel or sign in as an Admin.",
      },
      { status: 401 }
    );
  }

  try {
    await pullCatalogFromTursoToLocalSqlite(true);
    const triggerType = cronAuthorized ? "cron" : "manual_admin";
    const result = await syncAllEnabledSources(triggerType);
    return NextResponse.json({
      ok: true,
      cronSchedule: CRON_SCHEDULE_EXPRESSION,
      scheduleDescription: "Daily at 06:00 UTC (11:30 AM IST)",
      triggerType,
      sourcesSynced: result.logs.length,
      ...result,
      executedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Scheduled ingestion failed.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleCronIngest(request);
}

export async function POST(request: Request) {
  return handleCronIngest(request);
}

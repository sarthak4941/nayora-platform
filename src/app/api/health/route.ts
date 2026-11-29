import { NextResponse } from "next/server";
import { getDbStorageInfo, getManagedDatabaseConfig } from "@/lib/db";
import { getAllOpportunities } from "@/lib/repository";
import {
  DEFAULT_GEMINI_MODEL,
  getCopilotConfigurationStatus,
  getServerGeminiApiKey,
} from "@/lib/copilot";
import { listIngestionLogs } from "@/lib/ingestion";
import { isSessionSecretConfigured } from "@/lib/session-token";
import { getObjectStorageStatus } from "@/lib/storage";
import { pullCatalogFromTursoToLocalSqlite } from "@/lib/turso";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tursoState = await pullCatalogFromTursoToLocalSqlite();
    const storage = getDbStorageInfo();
    const managedConfig = getManagedDatabaseConfig();
    const objectStorage = getObjectStorageStatus();
    const opportunities = getAllOpportunities();
    const latestLogs = listIngestionLogs(5);
    const copilot = getCopilotConfigurationStatus();
    const hasSessionSecret = isSessionSecretConfigured();
    const hasGeminiKey = Boolean(getServerGeminiApiKey());

    // Keep provider, key-presence, and model diagnostics in server logs only (never in public UI/responses)
    console.info(
      `[NAYORA /api/health] hasGeminiKey=${hasGeminiKey} defaultModel=${DEFAULT_GEMINI_MODEL} provider=${copilot.provider} storageMode=${storage.mode}`
    );

    return NextResponse.json({
      ok: true,
      opportunitiesCount: opportunities.length,
      copilot: {
        available: copilot.configured,
      },
      cron: {
        path: "/api/cron/ingest",
        schedule: "0 6 * * *",
        scheduleDescription: "Daily at 06:00 UTC (11:30 AM IST)",
        cronSecretConfigured: managedConfig.cronSecretConfigured,
        lastExecutionAt: latestLogs[0]?.finishedAt ?? null,
        lastExecutionTrigger: latestLogs[0]?.triggerType ?? null,
        lastExecutionStatus: latestLogs[0]?.status ?? null,
      },
      storage: {
        mode:
          managedConfig.tursoConfigured && tursoState.synced
            ? "managed_turso_hybrid"
            : storage.mode,
        isServerless: storage.isServerless,
        persistentAcrossDeploys:
          storage.persistentAcrossDeploys ||
          (managedConfig.tursoConfigured && tursoState.synced),
        tursoState,
        objectStorage,
        managedConfig,
      },
      environment: {
        nodeVersion: process.version,
        hasSessionSecret,
        vercelEnv: process.env.VERCEL_ENV || null,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}

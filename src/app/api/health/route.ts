import { NextResponse } from "next/server";
import { getDbStorageInfo } from "@/lib/db";
import { getAllOpportunities } from "@/lib/repository";
import {
  DEFAULT_GEMINI_MODEL,
  getCopilotConfigurationStatus,
  getServerGeminiApiKey,
} from "@/lib/copilot";
import { isSessionSecretConfigured } from "@/lib/session-token";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const storage = getDbStorageInfo();
    const opportunities = getAllOpportunities();
    const copilot = getCopilotConfigurationStatus();
    const hasSessionSecret = isSessionSecretConfigured();
    const hasGeminiKey = Boolean(getServerGeminiApiKey());

    console.info(
      `[NAYORA /api/health] hasGeminiKey=${hasGeminiKey} provider=${copilot.provider} storageMode=${storage.mode}`
    );

    return NextResponse.json({
      ok: true,
      opportunitiesCount: opportunities.length,
      copilot: {
        ...copilot,
        hasGeminiKey,
        defaultModel: DEFAULT_GEMINI_MODEL,
      },
      storage: {
        mode: storage.mode,
        isServerless: storage.isServerless,
        persistentAcrossDeploys: storage.persistentAcrossDeploys,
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

import { NextResponse } from "next/server";
import { getDbStorageInfo } from "@/lib/db";
import { getAllOpportunities } from "@/lib/repository";
import { getCopilotConfigurationStatus } from "@/lib/copilot";
import { isSessionSecretConfigured } from "@/lib/session-token";

export async function GET() {
  try {
    const storage = getDbStorageInfo();
    const opportunities = getAllOpportunities();
    const copilot = getCopilotConfigurationStatus();
    const hasSessionSecret = isSessionSecretConfigured();

    return NextResponse.json({
      ok: true,
      opportunitiesCount: opportunities.length,
      copilot,
      storage: {
        mode: storage.mode,
        isServerless: storage.isServerless,
        persistentAcrossDeploys: storage.persistentAcrossDeploys,
      },
      environment: {
        nodeVersion: process.version,
        hasSessionSecret,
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

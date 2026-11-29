import { NextResponse } from "next/server";
import { getAllOpportunities } from "@/lib/repository";
import { getCopilotConfigurationStatus } from "@/lib/copilot";

export async function GET() {
  try {
    const opportunities = getAllOpportunities();
    const copilot = getCopilotConfigurationStatus();
    return NextResponse.json({
      ok: true,
      opportunitiesCount: opportunities.length,
      copilot,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}

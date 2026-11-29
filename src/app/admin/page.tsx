import React from "react";
import { getSessionUser, requireAdminUser } from "@/lib/auth";
import { getDbStorageInfo, getManagedDatabaseConfig } from "@/lib/db";
import {
  listIngestionLogs,
  listOpportunityCandidates,
  listOpportunityReports,
  listOpportunitySources,
} from "@/lib/ingestion";
import { getAllOpportunities } from "@/lib/repository";
import { getObjectStorageStatus } from "@/lib/storage";
import { pullCatalogFromTursoToLocalSqlite } from "@/lib/turso";
import { AdminClient } from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) {
    return <AdminClient authenticated={false} isAdmin={false} />;
  }

  const admin = await requireAdminUser();
  if (!admin) {
    return (
      <AdminClient
        authenticated={true}
        isAdmin={false}
        userEmail={user.email}
      />
    );
  }

  await pullCatalogFromTursoToLocalSqlite(true);

  return (
    <AdminClient
      authenticated={true}
      isAdmin={true}
      userEmail={admin.email}
      initialSources={listOpportunitySources()}
      initialCandidates={listOpportunityCandidates()}
      initialLogs={listIngestionLogs(30)}
      initialReports={listOpportunityReports()}
      initialOpportunities={getAllOpportunities(true)}
      initialHealth={{
        storage: getDbStorageInfo(),
        objectStorage: getObjectStorageStatus(),
        managedConfig: getManagedDatabaseConfig(),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      }}
    />
  );
}

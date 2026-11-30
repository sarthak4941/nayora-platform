import { getDb } from "./db.ts";

interface TursoValue {
  type: "null" | "integer" | "float" | "text" | "blob";
  value?: string;
  base64?: string;
}

interface TursoStmtResult {
  cols?: Array<{ name: string }>;
  rows?: TursoValue[][];
}

interface TursoPipelineResponse {
  results?: Array<{
    type: "ok" | "error";
    response?: { result?: TursoStmtResult };
    error?: { message?: string };
  }>;
}

const globalTursoCache = globalThis as unknown as {
  __lastTursoPullMs?: number;
  __tursoSchemaReady?: boolean;
};

export function isTursoConfigured(): boolean {
  return Boolean(
    process.env.TURSO_DATABASE_URL?.trim() &&
      process.env.TURSO_AUTH_TOKEN?.trim()
  );
}

export function normalizeTursoHttpEndpoint(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let normalized = trimmed;
  if (normalized.startsWith("libsql://")) {
    normalized = "https://" + normalized.slice("libsql://".length);
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return `${parsed.origin}/v2/pipeline`;
  } catch {
    return null;
  }
}

type SqlArg = string | number | Uint8Array | Buffer | null | undefined;

function toTursoArg(val: SqlArg): TursoValue {
  if (val === null || val === undefined) return { type: "null" };
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return { type: "blob", base64: Buffer.from(val).toString("base64") };
  }
  if (typeof val === "number") {
    return Number.isInteger(val)
      ? { type: "integer", value: String(val) }
      : { type: "float", value: String(val) };
  }
  return { type: "text", value: String(val) };
}

function parseTursoRow(
  cols: Array<{ name: string }>,
  row: TursoValue[]
): Record<string, string | number | Uint8Array | null> {
  const out: Record<string, string | number | Uint8Array | null> = {};
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i]?.name;
    if (!col) continue;
    const cell = row[i];
    if (!cell || cell.type === "null") {
      out[col] = null;
    } else if (cell.type === "blob") {
      out[col] = Buffer.from(cell.base64 ?? "", "base64");
    } else if (cell.type === "integer" || cell.type === "float") {
      out[col] = Number(cell.value ?? 0);
    } else {
      out[col] = String(cell.value ?? "");
    }
  }
  return out;
}

async function executeTursoPipeline(
  statements: Array<{
    sql: string;
    args?: SqlArg[];
  }>
): Promise<TursoStmtResult[]> {
  const rawUrl = process.env.TURSO_DATABASE_URL?.trim() || "";
  const token = process.env.TURSO_AUTH_TOKEN?.trim() || "";
  const endpoint = normalizeTursoHttpEndpoint(rawUrl);
  if (!endpoint || !token) {
    throw new Error("TURSO_NOT_CONFIGURED");
  }

  const requests = [
    ...statements.map((st) => ({
      type: "execute",
      stmt: {
        sql: st.sql,
        args: (st.args ?? []).map(toTursoArg),
      },
    })),
    { type: "close" },
  ];

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`Turso HTTP ${res.status}`);
  }

  const json = (await res.json()) as TursoPipelineResponse;
  const out: TursoStmtResult[] = [];
  for (const item of json.results ?? []) {
    if (item.type === "error") {
      throw new Error(item.error?.message || "Turso SQL error");
    }
    if (item.response?.result) {
      out.push(item.response.result);
    }
  }
  return out;
}

async function ensureTursoTables(): Promise<void> {
  if (globalTursoCache.__tursoSchemaReady) return;
  await executeTursoPipeline([
    {
      sql: `CREATE TABLE IF NOT EXISTS opportunity_sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        base_url TEXT NOT NULL,
        feed_url TEXT NOT NULL DEFAULT '',
        access_mode TEXT NOT NULL DEFAULT 'manual_review',
        enabled INTEGER NOT NULL DEFAULT 1,
        sync_interval_hours INTEGER NOT NULL DEFAULT 24,
        last_synced_at TEXT,
        last_status TEXT NOT NULL DEFAULT 'ready',
        last_error TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS opportunity_candidates (
        id TEXT PRIMARY KEY,
        source_id TEXT,
        external_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        organization TEXT NOT NULL,
        category TEXT NOT NULL,
        summary TEXT NOT NULL,
        description TEXT NOT NULL,
        who_can_apply TEXT NOT NULL DEFAULT '',
        eligibility_summary TEXT NOT NULL DEFAULT '',
        benefits_json TEXT NOT NULL DEFAULT '[]',
        stipend_or_amount_label TEXT NOT NULL DEFAULT '',
        application_start_date TEXT NOT NULL DEFAULT '',
        deadline TEXT NOT NULL DEFAULT 'rolling',
        deadline_type TEXT NOT NULL DEFAULT 'rolling',
        location_mode TEXT NOT NULL DEFAULT 'remote',
        location_label TEXT NOT NULL DEFAULT 'India (Pan-India)',
        official_url TEXT NOT NULL,
        source_url TEXT NOT NULL DEFAULT '',
        required_documents_json TEXT NOT NULL DEFAULT '[]',
        raw_payload_json TEXT NOT NULL DEFAULT '{}',
        verification_status TEXT NOT NULL DEFAULT 'pending_review',
        source_http_status INTEGER,
        reviewer_notes TEXT NOT NULL DEFAULT '',
        published_opportunity_id TEXT,
        discovered_at TEXT NOT NULL,
        reviewed_at TEXT,
        reviewed_by TEXT
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS opportunity_ingestion_logs (
        id TEXT PRIMARY KEY,
        source_id TEXT,
        trigger_type TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL,
        status TEXT NOT NULL,
        discovered_count INTEGER NOT NULL DEFAULT 0,
        new_candidates_count INTEGER NOT NULL DEFAULT 0,
        updated_count INTEGER NOT NULL DEFAULT 0,
        duplicate_count INTEGER NOT NULL DEFAULT 0,
        expired_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT NOT NULL DEFAULT ''
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS opportunity_reports (
        id TEXT PRIMARY KEY,
        opportunity_id TEXT NOT NULL,
        user_id TEXT,
        reason TEXT NOT NULL,
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        resolution_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        resolved_at TEXT
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS opportunities (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        organization TEXT NOT NULL,
        category TEXT NOT NULL,
        summary TEXT NOT NULL,
        description TEXT NOT NULL,
        who_can_apply TEXT NOT NULL DEFAULT '',
        eligibility_summary TEXT NOT NULL,
        education_requirement_text TEXT NOT NULL DEFAULT '',
        academic_criteria_text TEXT NOT NULL DEFAULT '',
        age_criteria_text TEXT NOT NULL DEFAULT '',
        income_criteria_text TEXT NOT NULL DEFAULT '',
        location_restrictions_text TEXT NOT NULL DEFAULT '',
        benefits_json TEXT NOT NULL,
        financial_benefit_type TEXT NOT NULL DEFAULT 'tuition_grant',
        stipend_or_amount_label TEXT NOT NULL DEFAULT '',
        application_start_date TEXT NOT NULL DEFAULT '',
        deadline TEXT NOT NULL,
        deadline_type TEXT NOT NULL,
        location_mode TEXT NOT NULL,
        location_label TEXT NOT NULL,
        eligible_regions_json TEXT NOT NULL,
        eligible_states_json TEXT NOT NULL DEFAULT '["Pan-India"]',
        eligible_courses_json TEXT NOT NULL,
        application_process_json TEXT NOT NULL,
        official_url TEXT NOT NULL,
        source_name TEXT NOT NULL,
        source_url TEXT NOT NULL DEFAULT '',
        source_type TEXT NOT NULL DEFAULT 'seed',
        source_id TEXT,
        source_hash TEXT NOT NULL DEFAULT '',
        opportunity_status TEXT NOT NULL DEFAULT 'open',
        is_published INTEGER NOT NULL DEFAULT 1,
        admin_locked INTEGER NOT NULL DEFAULT 0,
        verification_status TEXT NOT NULL,
        last_verified_at TEXT NOT NULL,
        required_documents_json TEXT NOT NULL,
        terminology_glossary_json TEXT NOT NULL,
        featured INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS eligibility_rules (
        id TEXT PRIMARY KEY,
        opportunity_id TEXT NOT NULL,
        rule_key TEXT NOT NULL,
        label TEXT NOT NULL,
        operator TEXT NOT NULL,
        expected_values_json TEXT NOT NULL,
        severity TEXT NOT NULL,
        explanation TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        email_verified_at TEXT,
        phone_verified_at TEXT,
        role TEXT NOT NULL DEFAULT 'student',
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS student_profiles (
        user_id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        profile_confirmed_at TEXT,
        education_level TEXT NOT NULL DEFAULT '',
        institution TEXT NOT NULL DEFAULT '',
        field_of_study TEXT NOT NULL DEFAULT '',
        year_of_study TEXT NOT NULL DEFAULT '',
        graduation_year INTEGER,
        gpa_raw REAL,
        gpa_scale TEXT NOT NULL DEFAULT '10.0',
        gpa_normalized_percent REAL,
        age INTEGER,
        annual_family_income_inr INTEGER,
        country TEXT NOT NULL DEFAULT 'India',
        state_region TEXT NOT NULL DEFAULT '',
        district TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        city_tier TEXT NOT NULL DEFAULT '',
        citizenship TEXT NOT NULL DEFAULT 'India',
        interests_json TEXT NOT NULL DEFAULT '[]',
        skills_json TEXT NOT NULL DEFAULT '[]',
        opportunity_preferences_json TEXT NOT NULL DEFAULT '[]',
        first_generation INTEGER,
        financial_need_eligible INTEGER,
        underrepresented_stem INTEGER,
        remote_only INTEGER NOT NULL DEFAULT 0,
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY,
        theme TEXT NOT NULL DEFAULT 'cream',
        language TEXT NOT NULL DEFAULT 'en',
        deadline_reminder_days INTEGER NOT NULL DEFAULT 7,
        email_notifications_enabled INTEGER NOT NULL DEFAULT 1,
        in_app_reminders_enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS saved_opportunities (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        opportunity_id TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        opportunity_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'preparing',
        priority TEXT NOT NULL DEFAULT 'medium',
        target_submission_date TEXT,
        submitted_at TEXT,
        outcome_notes TEXT NOT NULL DEFAULT '',
        personal_notes TEXT NOT NULL DEFAULT '',
        draft_statement TEXT NOT NULL DEFAULT '',
        reference_id TEXT,
        applicant_snapshot_json TEXT NOT NULL DEFAULT '',
        answers_json TEXT NOT NULL DEFAULT '{}',
        consent_confirmed INTEGER NOT NULL DEFAULT 0,
        submitted_type TEXT,
        external_opened_at TEXT,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS application_tasks (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'document',
        is_completed INTEGER NOT NULL DEFAULT 0,
        due_date TEXT,
        linked_document_id TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS application_documents (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        application_id TEXT,
        opportunity_id TEXT,
        doc_type_key TEXT NOT NULL,
        label TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_key TEXT NOT NULL,
        consent_given INTEGER NOT NULL DEFAULT 0,
        verification_status TEXT NOT NULL DEFAULT 'pending_confirmation',
        expiry_date TEXT,
        extracted_fields_json TEXT NOT NULL DEFAULT '{}',
        confirmed_fields_json TEXT NOT NULL DEFAULT '{}',
        confirmed_at TEXT,
        provider_scope TEXT NOT NULL DEFAULT 'general',
        storage_provider TEXT NOT NULL DEFAULT 'local_encrypted',
        blob_url TEXT,
        checksum_sha256 TEXT NOT NULL DEFAULT '',
        encrypted_data BLOB,
        encryption_iv TEXT NOT NULL DEFAULT '',
        encryption_tag TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS auth_otp_challenges (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        intent TEXT NOT NULL,
        destination TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        pending_display_name TEXT NOT NULL DEFAULT '',
        pending_email TEXT NOT NULL DEFAULT '',
        provider_sid TEXT NOT NULL DEFAULT '',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at TEXT NOT NULL,
        resend_available_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      )`,
    },
  ]);

  for (const alterSql of [
    `ALTER TABLE users ADD COLUMN phone TEXT`,
    `ALTER TABLE users ADD COLUMN email_verified_at TEXT`,
    `ALTER TABLE users ADD COLUMN phone_verified_at TEXT`,
  ]) {
    await executeTursoPipeline([{ sql: alterSql }]).catch(() => {});
  }

  globalTursoCache.__tursoSchemaReady = true;
}

export async function pullCatalogFromTursoToLocalSqlite(
  force = false
): Promise<{ configured: boolean; synced: boolean; error?: string }> {
  if (!isTursoConfigured()) {
    return { configured: false, synced: false };
  }
  const nowMs = Date.now();
  if (
    !force &&
    globalTursoCache.__lastTursoPullMs &&
    nowMs - globalTursoCache.__lastTursoPullMs < 60_000
  ) {
    return { configured: true, synced: true };
  }

  try {
    await ensureTursoTables();
    const results = await executeTursoPipeline([
      { sql: `SELECT * FROM opportunity_sources` },
      { sql: `SELECT * FROM opportunity_candidates` },
      { sql: `SELECT * FROM opportunity_ingestion_logs ORDER BY started_at DESC LIMIT 100` },
      { sql: `SELECT * FROM opportunity_reports` },
      { sql: `SELECT * FROM opportunities` },
      { sql: `SELECT * FROM eligibility_rules` },
    ]);

    const db = getDb();
    db.exec("BEGIN IMMEDIATE;");
    try {
      const toRows = (res?: TursoStmtResult) => {
        if (!res?.cols || !res.rows) return [];
        return res.rows.map((r) => parseTursoRow(res.cols!, r));
      };

      const upsertSource = db.prepare(`
        INSERT INTO opportunity_sources (
          id, name, provider_type, base_url, feed_url, access_mode, enabled,
          sync_interval_hours, last_synced_at, last_status, last_error, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          provider_type = excluded.provider_type,
          base_url = excluded.base_url,
          feed_url = excluded.feed_url,
          access_mode = excluded.access_mode,
          enabled = excluded.enabled,
          sync_interval_hours = excluded.sync_interval_hours,
          last_synced_at = excluded.last_synced_at,
          last_status = excluded.last_status,
          last_error = excluded.last_error
      `);
      for (const s of toRows(results[0])) {
        upsertSource.run(
          s.id, s.name, s.provider_type, s.base_url, s.feed_url, s.access_mode,
          s.enabled, s.sync_interval_hours, s.last_synced_at, s.last_status,
          s.last_error, s.created_at
        );
      }

      const upsertCand = db.prepare(`
        INSERT INTO opportunity_candidates (
          id, source_id, external_key, title, organization, category, summary, description,
          who_can_apply, eligibility_summary, benefits_json, stipend_or_amount_label,
          application_start_date, deadline, deadline_type, location_mode, location_label,
          official_url, source_url, required_documents_json, raw_payload_json,
          verification_status, source_http_status, reviewer_notes,
          published_opportunity_id, discovered_at, reviewed_at, reviewed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          verification_status = excluded.verification_status,
          source_http_status = excluded.source_http_status,
          reviewer_notes = excluded.reviewer_notes,
          published_opportunity_id = excluded.published_opportunity_id,
          reviewed_at = excluded.reviewed_at,
          reviewed_by = excluded.reviewed_by
      `);
      for (const c of toRows(results[1])) {
        upsertCand.run(
          c.id, c.source_id, c.external_key, c.title, c.organization, c.category,
          c.summary, c.description, c.who_can_apply, c.eligibility_summary,
          c.benefits_json, c.stipend_or_amount_label, c.application_start_date,
          c.deadline, c.deadline_type, c.location_mode, c.location_label,
          c.official_url, c.source_url, c.required_documents_json, c.raw_payload_json,
          c.verification_status, c.source_http_status, c.reviewer_notes,
          c.published_opportunity_id, c.discovered_at, c.reviewed_at, c.reviewed_by
        );
      }

      const upsertLog = db.prepare(`
        INSERT OR IGNORE INTO opportunity_ingestion_logs (
          id, source_id, trigger_type, started_at, finished_at, status,
          discovered_count, new_candidates_count, updated_count, duplicate_count, expired_count, error_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const l of toRows(results[2])) {
        upsertLog.run(
          l.id, l.source_id, l.trigger_type, l.started_at, l.finished_at, l.status,
          l.discovered_count, l.new_candidates_count, l.updated_count,
          l.duplicate_count, l.expired_count, l.error_message
        );
      }

      const upsertOpp = db.prepare(`
        INSERT INTO opportunities (
          id, slug, title, organization, category, summary, description,
          who_can_apply, eligibility_summary, education_requirement_text,
          academic_criteria_text, age_criteria_text, income_criteria_text,
          location_restrictions_text, benefits_json, financial_benefit_type,
          stipend_or_amount_label, application_start_date, deadline, deadline_type,
          location_mode, location_label, eligible_regions_json, eligible_states_json,
          eligible_courses_json, application_process_json, official_url, source_name,
          source_url, source_type, source_id, source_hash, opportunity_status,
          is_published, admin_locked, verification_status, last_verified_at,
          required_documents_json, terminology_glossary_json, featured, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deadline = excluded.deadline,
          deadline_type = excluded.deadline_type,
          official_url = excluded.official_url,
          source_url = excluded.source_url,
          opportunity_status = excluded.opportunity_status,
          is_published = excluded.is_published,
          verification_status = excluded.verification_status,
          last_verified_at = excluded.last_verified_at
      `);
      for (const o of toRows(results[4])) {
        upsertOpp.run(
          o.id, o.slug, o.title, o.organization, o.category, o.summary, o.description,
          o.who_can_apply, o.eligibility_summary, o.education_requirement_text,
          o.academic_criteria_text, o.age_criteria_text, o.income_criteria_text,
          o.location_restrictions_text, o.benefits_json, o.financial_benefit_type,
          o.stipend_or_amount_label, o.application_start_date, o.deadline,
          o.deadline_type, o.location_mode, o.location_label, o.eligible_regions_json,
          o.eligible_states_json, o.eligible_courses_json, o.application_process_json,
          o.official_url, o.source_name, o.source_url, o.source_type, o.source_id,
          o.source_hash, o.opportunity_status, o.is_published, o.admin_locked,
          o.verification_status, o.last_verified_at, o.required_documents_json,
          o.terminology_glossary_json, o.featured, o.created_at
        );
      }

      const upsertRule = db.prepare(`
        INSERT OR IGNORE INTO eligibility_rules (
          id, opportunity_id, rule_key, label, operator, expected_values_json,
          severity, explanation, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of toRows(results[5])) {
        upsertRule.run(
          r.id, r.opportunity_id, r.rule_key, r.label, r.operator,
          r.expected_values_json, r.severity, r.explanation, r.sort_order
        );
      }

      db.exec("COMMIT;");
    } catch (e) {
      db.exec("ROLLBACK;");
      throw e;
    }

    globalTursoCache.__lastTursoPullMs = Date.now();
    return { configured: true, synced: true };
  } catch (err) {
    return {
      configured: true,
      synced: false,
      error: err instanceof Error ? err.message : "Turso pull failed",
    };
  }
}

export async function pushCatalogAndLogsToTurso(): Promise<{
  configured: boolean;
  persisted: boolean;
  error?: string;
}> {
  if (!isTursoConfigured()) {
    return { configured: false, persisted: false };
  }
  try {
    await ensureTursoTables();
    const db = getDb();
    const sources = db.prepare(`SELECT * FROM opportunity_sources`).all() as Array<
      Record<string, string | number | null>
    >;
    const candidates = db
      .prepare(`SELECT * FROM opportunity_candidates`)
      .all() as Array<Record<string, string | number | null>>;
    const logs = db
      .prepare(
        `SELECT * FROM opportunity_ingestion_logs ORDER BY started_at DESC LIMIT 60`
      )
      .all() as Array<Record<string, string | number | null>>;
    const opps = db.prepare(`SELECT * FROM opportunities`).all() as Array<
      Record<string, string | number | null>
    >;
    const rules = db.prepare(`SELECT * FROM eligibility_rules`).all() as Array<
      Record<string, string | number | null>
    >;

    const statements: Array<{
      sql: string;
      args: Array<string | number | null | undefined>;
    }> = [];

    for (const s of sources) {
      statements.push({
        sql: `INSERT INTO opportunity_sources (
          id, name, provider_type, base_url, feed_url, access_mode, enabled,
          sync_interval_hours, last_synced_at, last_status, last_error, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          last_synced_at = excluded.last_synced_at,
          last_status = excluded.last_status,
          last_error = excluded.last_error,
          enabled = excluded.enabled,
          access_mode = excluded.access_mode,
          feed_url = excluded.feed_url`,
        args: [
          s.id, s.name, s.provider_type, s.base_url, s.feed_url, s.access_mode,
          s.enabled, s.sync_interval_hours, s.last_synced_at, s.last_status,
          s.last_error, s.created_at,
        ],
      });
    }

    for (const c of candidates) {
      statements.push({
        sql: `INSERT INTO opportunity_candidates (
          id, source_id, external_key, title, organization, category, summary, description,
          who_can_apply, eligibility_summary, benefits_json, stipend_or_amount_label,
          application_start_date, deadline, deadline_type, location_mode, location_label,
          official_url, source_url, required_documents_json, raw_payload_json,
          verification_status, source_http_status, reviewer_notes,
          published_opportunity_id, discovered_at, reviewed_at, reviewed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          verification_status = excluded.verification_status,
          source_http_status = excluded.source_http_status,
          reviewer_notes = excluded.reviewer_notes,
          published_opportunity_id = excluded.published_opportunity_id,
          reviewed_at = excluded.reviewed_at,
          reviewed_by = excluded.reviewed_by`,
        args: [
          c.id, c.source_id, c.external_key, c.title, c.organization, c.category,
          c.summary, c.description, c.who_can_apply, c.eligibility_summary,
          c.benefits_json, c.stipend_or_amount_label, c.application_start_date,
          c.deadline, c.deadline_type, c.location_mode, c.location_label,
          c.official_url, c.source_url, c.required_documents_json, c.raw_payload_json,
          c.verification_status, c.source_http_status, c.reviewer_notes,
          c.published_opportunity_id, c.discovered_at, c.reviewed_at, c.reviewed_by,
        ],
      });
    }

    for (const l of logs) {
      statements.push({
        sql: `INSERT OR IGNORE INTO opportunity_ingestion_logs (
          id, source_id, trigger_type, started_at, finished_at, status,
          discovered_count, new_candidates_count, updated_count, duplicate_count, expired_count, error_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          l.id, l.source_id, l.trigger_type, l.started_at, l.finished_at, l.status,
          l.discovered_count, l.new_candidates_count, l.updated_count,
          l.duplicate_count, l.expired_count, l.error_message,
        ],
      });
    }

    for (const o of opps) {
      statements.push({
        sql: `INSERT INTO opportunities (
          id, slug, title, organization, category, summary, description,
          who_can_apply, eligibility_summary, education_requirement_text,
          academic_criteria_text, age_criteria_text, income_criteria_text,
          location_restrictions_text, benefits_json, financial_benefit_type,
          stipend_or_amount_label, application_start_date, deadline, deadline_type,
          location_mode, location_label, eligible_regions_json, eligible_states_json,
          eligible_courses_json, application_process_json, official_url, source_name,
          source_url, source_type, source_id, source_hash, opportunity_status,
          is_published, admin_locked, verification_status, last_verified_at,
          required_documents_json, terminology_glossary_json, featured, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deadline = excluded.deadline,
          deadline_type = excluded.deadline_type,
          official_url = excluded.official_url,
          source_url = excluded.source_url,
          opportunity_status = excluded.opportunity_status,
          is_published = excluded.is_published,
          verification_status = excluded.verification_status,
          last_verified_at = excluded.last_verified_at`,
        args: [
          o.id, o.slug, o.title, o.organization, o.category, o.summary, o.description,
          o.who_can_apply, o.eligibility_summary, o.education_requirement_text,
          o.academic_criteria_text, o.age_criteria_text, o.income_criteria_text,
          o.location_restrictions_text, o.benefits_json, o.financial_benefit_type,
          o.stipend_or_amount_label, o.application_start_date, o.deadline,
          o.deadline_type, o.location_mode, o.location_label, o.eligible_regions_json,
          o.eligible_states_json, o.eligible_courses_json, o.application_process_json,
          o.official_url, o.source_name, o.source_url, o.source_type, o.source_id,
          o.source_hash, o.opportunity_status, o.is_published, o.admin_locked,
          o.verification_status, o.last_verified_at, o.required_documents_json,
          o.terminology_glossary_json, o.featured, o.created_at,
        ],
      });
    }

    for (const r of rules) {
      statements.push({
        sql: `INSERT OR IGNORE INTO eligibility_rules (
          id, opportunity_id, rule_key, label, operator, expected_values_json,
          severity, explanation, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          r.id, r.opportunity_id, r.rule_key, r.label, r.operator,
          r.expected_values_json, r.severity, r.explanation, r.sort_order,
        ],
      });
    }

    // Execute in batches of 40 statements for safe payload sizes
    for (let i = 0; i < statements.length; i += 40) {
      await executeTursoPipeline(statements.slice(i, i + 40));
    }
    globalTursoCache.__lastTursoPullMs = Date.now();
    return { configured: true, persisted: true };
  } catch (err) {
    return {
      configured: true,
      persisted: false,
      error: err instanceof Error ? err.message : "Turso persist failed",
    };
  }
}

export async function pullUserWorkspaceFromTurso(params: {
  userId?: string;
  email?: string;
  phone?: string;
}): Promise<{ configured: boolean; found: boolean }> {
  if (!isTursoConfigured()) {
    return { configured: false, found: false };
  }
  const { userId, email, phone } = params;
  if (!userId && !email && !phone) {
    return { configured: true, found: false };
  }
  try {
    await ensureTursoTables();
    const userRes = await executeTursoPipeline([
      userId
        ? { sql: `SELECT * FROM users WHERE id = ? LIMIT 1`, args: [userId] }
        : email
          ? {
              sql: `SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`,
              args: [email],
            }
          : {
              sql: `SELECT * FROM users WHERE phone = ? LIMIT 1`,
              args: [phone!],
            },
    ]);
    const uCols = userRes[0]?.cols;
    const uRows = userRes[0]?.rows;
    if (!uCols || !uRows || uRows.length === 0) {
      return { configured: true, found: false };
    }
    const u = parseTursoRow(uCols, uRows[0]);
    const uid = String(u.id);

    const workspaceRes = await executeTursoPipeline([
      { sql: `SELECT * FROM student_profiles WHERE user_id = ?`, args: [uid] },
      { sql: `SELECT * FROM user_preferences WHERE user_id = ?`, args: [uid] },
      { sql: `SELECT * FROM saved_opportunities WHERE user_id = ?`, args: [uid] },
      { sql: `SELECT * FROM applications WHERE user_id = ?`, args: [uid] },
      { sql: `SELECT * FROM application_tasks WHERE user_id = ?`, args: [uid] },
      { sql: `SELECT * FROM application_documents WHERE user_id = ?`, args: [uid] },
    ]);

    const toRows = (res?: TursoStmtResult) => {
      if (!res?.cols || !res.rows) return [];
      return res.rows.map((r) => parseTursoRow(res.cols!, r));
    };

    const db = getDb();
    db.exec("BEGIN IMMEDIATE;");
    try {
      db.prepare(
        `INSERT INTO users (id, email, phone, password_hash, display_name, is_demo, email_verified_at, phone_verified_at, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           display_name = excluded.display_name,
           phone = COALESCE(excluded.phone, users.phone),
           email_verified_at = COALESCE(excluded.email_verified_at, users.email_verified_at),
           phone_verified_at = COALESCE(excluded.phone_verified_at, users.phone_verified_at),
           role = excluded.role`
      ).run(
        u.id,
        u.email,
        u.phone ?? null,
        u.password_hash,
        u.display_name,
        u.is_demo,
        u.email_verified_at ?? null,
        u.phone_verified_at ?? null,
        u.role ?? "student",
        u.created_at
      );

      for (const p of toRows(workspaceRes[0])) {
        db.prepare(
          `INSERT INTO student_profiles (
            user_id, full_name, phone, profile_confirmed_at, education_level, institution,
            field_of_study, year_of_study, graduation_year, gpa_raw, gpa_scale,
            gpa_normalized_percent, age, annual_family_income_inr, country, state_region,
            district, city, city_tier, citizenship, interests_json, skills_json,
            opportunity_preferences_json, first_generation, financial_need_eligible,
            underrepresented_stem, remote_only, onboarding_completed, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            full_name = excluded.full_name,
            phone = excluded.phone,
            profile_confirmed_at = excluded.profile_confirmed_at,
            education_level = excluded.education_level,
            institution = excluded.institution,
            field_of_study = excluded.field_of_study,
            year_of_study = excluded.year_of_study,
            graduation_year = excluded.graduation_year,
            gpa_raw = excluded.gpa_raw,
            gpa_scale = excluded.gpa_scale,
            gpa_normalized_percent = excluded.gpa_normalized_percent,
            age = excluded.age,
            annual_family_income_inr = excluded.annual_family_income_inr,
            country = excluded.country,
            state_region = excluded.state_region,
            district = excluded.district,
            city = excluded.city,
            city_tier = excluded.city_tier,
            citizenship = excluded.citizenship,
            interests_json = excluded.interests_json,
            skills_json = excluded.skills_json,
            opportunity_preferences_json = excluded.opportunity_preferences_json,
            first_generation = excluded.first_generation,
            financial_need_eligible = excluded.financial_need_eligible,
            underrepresented_stem = excluded.underrepresented_stem,
            remote_only = excluded.remote_only,
            onboarding_completed = excluded.onboarding_completed,
            updated_at = excluded.updated_at`
        ).run(
          p.user_id, p.full_name, p.phone ?? "", p.profile_confirmed_at, p.education_level,
          p.institution, p.field_of_study, p.year_of_study, p.graduation_year, p.gpa_raw,
          p.gpa_scale, p.gpa_normalized_percent, p.age, p.annual_family_income_inr,
          p.country, p.state_region, p.district, p.city, p.city_tier, p.citizenship,
          p.interests_json, p.skills_json, p.opportunity_preferences_json,
          p.first_generation, p.financial_need_eligible, p.underrepresented_stem,
          p.remote_only, p.onboarding_completed, p.updated_at
        );
      }

      for (const pref of toRows(workspaceRes[1])) {
        db.prepare(
          `INSERT INTO user_preferences (
            user_id, theme, language, deadline_reminder_days,
            email_notifications_enabled, in_app_reminders_enabled, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            theme = excluded.theme,
            language = excluded.language,
            deadline_reminder_days = excluded.deadline_reminder_days,
            email_notifications_enabled = excluded.email_notifications_enabled,
            in_app_reminders_enabled = excluded.in_app_reminders_enabled,
            updated_at = excluded.updated_at`
        ).run(
          pref.user_id, pref.theme, pref.language, pref.deadline_reminder_days,
          pref.email_notifications_enabled, pref.in_app_reminders_enabled, pref.updated_at
        );
      }

      for (const s of toRows(workspaceRes[2])) {
        db.prepare(
          `INSERT OR IGNORE INTO saved_opportunities (id, user_id, opportunity_id, notes, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(s.id, s.user_id, s.opportunity_id, s.notes, s.created_at);
      }

      for (const a of toRows(workspaceRes[3])) {
        db.prepare(
          `INSERT INTO applications (
            id, user_id, opportunity_id, status, priority, target_submission_date,
            submitted_at, outcome_notes, personal_notes, draft_statement,
            reference_id, applicant_snapshot_json, answers_json, consent_confirmed,
            submitted_type, external_opened_at, updated_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            priority = excluded.priority,
            target_submission_date = excluded.target_submission_date,
            submitted_at = excluded.submitted_at,
            outcome_notes = excluded.outcome_notes,
            personal_notes = excluded.personal_notes,
            draft_statement = excluded.draft_statement,
            reference_id = excluded.reference_id,
            applicant_snapshot_json = excluded.applicant_snapshot_json,
            answers_json = excluded.answers_json,
            consent_confirmed = excluded.consent_confirmed,
            submitted_type = excluded.submitted_type,
            external_opened_at = excluded.external_opened_at,
            updated_at = excluded.updated_at`
        ).run(
          a.id, a.user_id, a.opportunity_id, a.status, a.priority, a.target_submission_date,
          a.submitted_at, a.outcome_notes, a.personal_notes, a.draft_statement,
          a.reference_id, a.applicant_snapshot_json ?? "", a.answers_json ?? "{}",
          a.consent_confirmed ?? 0, a.submitted_type, a.external_opened_at,
          a.updated_at, a.created_at
        );
      }

      for (const t of toRows(workspaceRes[4])) {
        db.prepare(
          `INSERT INTO application_tasks (
            id, application_id, user_id, title, category, is_completed,
            due_date, linked_document_id, sort_order, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            is_completed = excluded.is_completed,
            linked_document_id = excluded.linked_document_id`
        ).run(
          t.id, t.application_id, t.user_id, t.title, t.category,
          t.is_completed, t.due_date, t.linked_document_id, t.sort_order, t.created_at
        );
      }

      for (const d of toRows(workspaceRes[5])) {
        db.prepare(
          `INSERT INTO application_documents (
            id, user_id, application_id, opportunity_id, doc_type_key, label,
            file_name, mime_type, size_bytes, storage_key, consent_given,
            verification_status, expiry_date, extracted_fields_json,
            confirmed_fields_json, confirmed_at, provider_scope,
            storage_provider, blob_url, checksum_sha256,
            encrypted_data, encryption_iv, encryption_tag, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            label = excluded.label,
            verification_status = excluded.verification_status,
            expiry_date = excluded.expiry_date,
            confirmed_fields_json = excluded.confirmed_fields_json,
            confirmed_at = excluded.confirmed_at,
            provider_scope = excluded.provider_scope,
            blob_url = excluded.blob_url`
        ).run(
          d.id, d.user_id, d.application_id, d.opportunity_id, d.doc_type_key,
          d.label, d.file_name, d.mime_type, d.size_bytes, d.storage_key,
          d.consent_given, d.verification_status ?? "pending_confirmation",
          d.expiry_date, d.extracted_fields_json ?? "{}",
          d.confirmed_fields_json ?? "{}", d.confirmed_at, d.provider_scope ?? "general",
          d.storage_provider ?? "local_encrypted", d.blob_url, d.checksum_sha256 ?? "",
          d.encrypted_data, d.encryption_iv ?? "", d.encryption_tag ?? "", d.created_at
        );
      }

      db.exec("COMMIT;");
    } catch (e) {
      db.exec("ROLLBACK;");
      throw e;
    }
    return { configured: true, found: true };
  } catch {
    return { configured: true, found: false };
  }
}

export async function pushUserWorkspaceToTurso(userId: string): Promise<void> {
  if (!isTursoConfigured() || !userId) return;
  try {
    await ensureTursoTables();
    const db = getDb();
    const userRow = db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(userId) as Record<string, SqlArg> | undefined;
    if (!userRow) return;

    const profileRow = db
      .prepare(`SELECT * FROM student_profiles WHERE user_id = ?`)
      .get(userId) as Record<string, SqlArg> | undefined;
    const prefRow = db
      .prepare(`SELECT * FROM user_preferences WHERE user_id = ?`)
      .get(userId) as Record<string, SqlArg> | undefined;
    const savedRows = db
      .prepare(`SELECT * FROM saved_opportunities WHERE user_id = ?`)
      .all(userId) as Array<Record<string, SqlArg>>;
    const appRows = db
      .prepare(`SELECT * FROM applications WHERE user_id = ?`)
      .all(userId) as Array<Record<string, SqlArg>>;
    const taskRows = db
      .prepare(`SELECT * FROM application_tasks WHERE user_id = ?`)
      .all(userId) as Array<Record<string, SqlArg>>;
    const docRows = db
      .prepare(`SELECT * FROM application_documents WHERE user_id = ?`)
      .all(userId) as Array<Record<string, SqlArg>>;

    const statements: Array<{ sql: string; args: SqlArg[] }> = [
      {
        sql: `INSERT INTO users (id, email, phone, password_hash, display_name, is_demo, email_verified_at, phone_verified_at, role, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                display_name = excluded.display_name,
                phone = COALESCE(excluded.phone, users.phone),
                email_verified_at = COALESCE(excluded.email_verified_at, users.email_verified_at),
                phone_verified_at = COALESCE(excluded.phone_verified_at, users.phone_verified_at),
                role = excluded.role`,
        args: [
          userRow.id, userRow.email, userRow.phone ?? null, userRow.password_hash, userRow.display_name,
          userRow.is_demo, userRow.email_verified_at ?? null, userRow.phone_verified_at ?? null,
          userRow.role ?? "student", userRow.created_at,
        ],
      },
    ];

    if (profileRow) {
      statements.push({
        sql: `INSERT INTO student_profiles (
          user_id, full_name, phone, profile_confirmed_at, education_level, institution,
          field_of_study, year_of_study, graduation_year, gpa_raw, gpa_scale,
          gpa_normalized_percent, age, annual_family_income_inr, country, state_region,
          district, city, city_tier, citizenship, interests_json, skills_json,
          opportunity_preferences_json, first_generation, financial_need_eligible,
          underrepresented_stem, remote_only, onboarding_completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          full_name = excluded.full_name, phone = excluded.phone,
          profile_confirmed_at = excluded.profile_confirmed_at,
          education_level = excluded.education_level, institution = excluded.institution,
          field_of_study = excluded.field_of_study, year_of_study = excluded.year_of_study,
          graduation_year = excluded.graduation_year, gpa_raw = excluded.gpa_raw,
          gpa_scale = excluded.gpa_scale, gpa_normalized_percent = excluded.gpa_normalized_percent,
          age = excluded.age, annual_family_income_inr = excluded.annual_family_income_inr,
          country = excluded.country, state_region = excluded.state_region,
          district = excluded.district, city = excluded.city, city_tier = excluded.city_tier,
          citizenship = excluded.citizenship, interests_json = excluded.interests_json,
          skills_json = excluded.skills_json,
          opportunity_preferences_json = excluded.opportunity_preferences_json,
          first_generation = excluded.first_generation,
          financial_need_eligible = excluded.financial_need_eligible,
          underrepresented_stem = excluded.underrepresented_stem,
          remote_only = excluded.remote_only,
          onboarding_completed = excluded.onboarding_completed, updated_at = excluded.updated_at`,
        args: [
          profileRow.user_id, profileRow.full_name, profileRow.phone ?? "",
          profileRow.profile_confirmed_at, profileRow.education_level, profileRow.institution,
          profileRow.field_of_study, profileRow.year_of_study, profileRow.graduation_year,
          profileRow.gpa_raw, profileRow.gpa_scale, profileRow.gpa_normalized_percent,
          profileRow.age, profileRow.annual_family_income_inr, profileRow.country,
          profileRow.state_region, profileRow.district, profileRow.city, profileRow.city_tier,
          profileRow.citizenship, profileRow.interests_json, profileRow.skills_json,
          profileRow.opportunity_preferences_json, profileRow.first_generation,
          profileRow.financial_need_eligible, profileRow.underrepresented_stem,
          profileRow.remote_only, profileRow.onboarding_completed, profileRow.updated_at,
        ],
      });
    }

    if (prefRow) {
      statements.push({
        sql: `INSERT INTO user_preferences (
          user_id, theme, language, deadline_reminder_days,
          email_notifications_enabled, in_app_reminders_enabled, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          theme = excluded.theme, language = excluded.language,
          deadline_reminder_days = excluded.deadline_reminder_days,
          email_notifications_enabled = excluded.email_notifications_enabled,
          in_app_reminders_enabled = excluded.in_app_reminders_enabled,
          updated_at = excluded.updated_at`,
        args: [
          prefRow.user_id, prefRow.theme, prefRow.language, prefRow.deadline_reminder_days,
          prefRow.email_notifications_enabled, prefRow.in_app_reminders_enabled, prefRow.updated_at,
        ],
      });
    }

    for (const s of savedRows) {
      statements.push({
        sql: `INSERT OR IGNORE INTO saved_opportunities (id, user_id, opportunity_id, notes, created_at)
              VALUES (?, ?, ?, ?, ?)`,
        args: [s.id, s.user_id, s.opportunity_id, s.notes, s.created_at],
      });
    }

    for (const a of appRows) {
      statements.push({
        sql: `INSERT INTO applications (
          id, user_id, opportunity_id, status, priority, target_submission_date,
          submitted_at, outcome_notes, personal_notes, draft_statement,
          reference_id, applicant_snapshot_json, answers_json, consent_confirmed,
          submitted_type, external_opened_at, updated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status, priority = excluded.priority,
          target_submission_date = excluded.target_submission_date,
          submitted_at = excluded.submitted_at, outcome_notes = excluded.outcome_notes,
          personal_notes = excluded.personal_notes, draft_statement = excluded.draft_statement,
          reference_id = excluded.reference_id,
          applicant_snapshot_json = excluded.applicant_snapshot_json,
          answers_json = excluded.answers_json, consent_confirmed = excluded.consent_confirmed,
          submitted_type = excluded.submitted_type,
          external_opened_at = excluded.external_opened_at, updated_at = excluded.updated_at`,
        args: [
          a.id, a.user_id, a.opportunity_id, a.status, a.priority, a.target_submission_date,
          a.submitted_at, a.outcome_notes, a.personal_notes, a.draft_statement,
          a.reference_id, a.applicant_snapshot_json ?? "", a.answers_json ?? "{}",
          a.consent_confirmed ?? 0, a.submitted_type, a.external_opened_at,
          a.updated_at, a.created_at,
        ],
      });
    }

    for (const t of taskRows) {
      statements.push({
        sql: `INSERT INTO application_tasks (
          id, application_id, user_id, title, category, is_completed,
          due_date, linked_document_id, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          is_completed = excluded.is_completed, linked_document_id = excluded.linked_document_id`,
        args: [
          t.id, t.application_id, t.user_id, t.title, t.category,
          t.is_completed, t.due_date, t.linked_document_id, t.sort_order, t.created_at,
        ],
      });
    }

    for (const d of docRows) {
      statements.push({
        sql: `INSERT INTO application_documents (
          id, user_id, application_id, opportunity_id, doc_type_key, label,
          file_name, mime_type, size_bytes, storage_key, consent_given,
          verification_status, expiry_date, extracted_fields_json,
          confirmed_fields_json, confirmed_at, provider_scope,
          storage_provider, blob_url, checksum_sha256,
          encrypted_data, encryption_iv, encryption_tag, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          label = excluded.label, verification_status = excluded.verification_status,
          expiry_date = excluded.expiry_date,
          confirmed_fields_json = excluded.confirmed_fields_json,
          confirmed_at = excluded.confirmed_at, provider_scope = excluded.provider_scope,
          blob_url = excluded.blob_url`,
        args: [
          d.id, d.user_id, d.application_id, d.opportunity_id, d.doc_type_key,
          d.label, d.file_name, d.mime_type, d.size_bytes, d.storage_key,
          d.consent_given, d.verification_status ?? "pending_confirmation",
          d.expiry_date, d.extracted_fields_json ?? "{}",
          d.confirmed_fields_json ?? "{}", d.confirmed_at, d.provider_scope ?? "general",
          d.storage_provider ?? "local_encrypted", d.blob_url, d.checksum_sha256 ?? "",
          d.encrypted_data, d.encryption_iv ?? "", d.encryption_tag ?? "", d.created_at,
        ],
      });
    }

    for (let i = 0; i < statements.length; i += 25) {
      await executeTursoPipeline(statements.slice(i, i + 25));
    }
  } catch {
    // Preserve local response without crashing if remote sync transient issue occurs
  }
}

export async function deleteDocumentFromTurso(
  userId: string,
  documentId: string
): Promise<void> {
  if (!isTursoConfigured()) return;
  try {
    await executeTursoPipeline([
      {
        sql: `DELETE FROM application_documents WHERE id = ? AND user_id = ?`,
        args: [documentId, userId],
      },
    ]);
  } catch {
    // Non-fatal cleanup
  }
}

export async function pushOtpChallengeToTurso(challengeId: string): Promise<void> {
  if (!isTursoConfigured() || !challengeId) return;
  try {
    await ensureTursoTables();
    const db = getDb();
    const row = db
      .prepare(`SELECT * FROM auth_otp_challenges WHERE id = ?`)
      .get(challengeId) as Record<string, SqlArg> | undefined;
    if (!row) return;
    await executeTursoPipeline([
      {
        sql: `INSERT INTO auth_otp_challenges (
          id, channel, intent, destination, code_hash, salt,
          pending_display_name, pending_email, provider_sid, attempts,
          max_attempts, expires_at, resend_available_at, consumed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          attempts = excluded.attempts,
          consumed_at = excluded.consumed_at`,
        args: [
          row.id,
          row.channel,
          row.intent,
          row.destination,
          row.code_hash,
          row.salt,
          row.pending_display_name ?? "",
          row.pending_email ?? "",
          row.provider_sid ?? "",
          row.attempts ?? 0,
          row.max_attempts ?? 5,
          row.expires_at,
          row.resend_available_at,
          row.consumed_at ?? null,
          row.created_at,
        ],
      },
    ]);
  } catch {
    // Non-fatal fallback to local sqlite
  }
}

export async function pullOtpChallengeFromTurso(challengeId: string): Promise<void> {
  if (!isTursoConfigured() || !challengeId) return;
  try {
    await ensureTursoTables();
    const res = await executeTursoPipeline([
      {
        sql: `SELECT * FROM auth_otp_challenges WHERE id = ? LIMIT 1`,
        args: [challengeId],
      },
    ]);
    const cols = res[0]?.cols;
    const rows = res[0]?.rows;
    if (!cols || !rows || rows.length === 0) return;
    const c = parseTursoRow(cols, rows[0]);
    const db = getDb();
    db.prepare(
      `INSERT INTO auth_otp_challenges (
        id, channel, intent, destination, code_hash, salt,
        pending_display_name, pending_email, provider_sid, attempts,
        max_attempts, expires_at, resend_available_at, consumed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        attempts = MAX(auth_otp_challenges.attempts, excluded.attempts),
        consumed_at = COALESCE(auth_otp_challenges.consumed_at, excluded.consumed_at)`
    ).run(
      c.id,
      c.channel,
      c.intent,
      c.destination,
      c.code_hash,
      c.salt,
      c.pending_display_name ?? "",
      c.pending_email ?? "",
      c.provider_sid ?? "",
      c.attempts ?? 0,
      c.max_attempts ?? 5,
      c.expires_at,
      c.resend_available_at,
      c.consumed_at ?? null,
      c.created_at
    );
  } catch {
    // Non-fatal
  }
}

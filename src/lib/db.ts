import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  DEMO_ACCOUNT_CREDENTIALS,
  DEFAULT_DEMO_PROFILE,
  SEED_OPPORTUNITIES,
} from "./seed-data.ts";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

export interface SqliteStatement {
  run: (...params: unknown[]) => {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

export interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

const globalForDb = globalThis as unknown as {
  __nayoraDb?: SqliteDatabase;
  __nayoraDbPath?: string;
};

export function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasswordSync(
  password: string,
  storedHash: string
): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function getResolvedDbPath(): string {
  const configured = process.env.NAYORA_DB_PATH?.trim();
  if (configured) {
    return configured === ":memory:"
      ? ":memory:"
      : path.isAbsolute(configured)
        ? configured
        : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), "data", "nayora.db");
}

function ensureColumn(
  db: SqliteDatabase,
  tableName: string,
  columnName: string,
  definition: string
) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = cols.some((c) => String(c.name) === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

function initSchema(db: SqliteDatabase) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL DEFAULT '',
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
    );

    CREATE TABLE IF NOT EXISTS opportunities (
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
      eligible_states_json TEXT NOT NULL DEFAULT '[]',
      eligible_courses_json TEXT NOT NULL DEFAULT '[]',
      application_process_json TEXT NOT NULL DEFAULT '[]',
      official_url TEXT NOT NULL,
      source_name TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      required_documents_json TEXT NOT NULL,
      terminology_glossary_json TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS eligibility_rules (
      id TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      rule_key TEXT NOT NULL,
      label TEXT NOT NULL,
      operator TEXT NOT NULL,
      expected_values_json TEXT NOT NULL,
      severity TEXT NOT NULL,
      explanation TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_opportunities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, opportunity_id)
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'preparing',
      priority TEXT NOT NULL DEFAULT 'medium',
      target_submission_date TEXT,
      submitted_at TEXT,
      outcome_notes TEXT NOT NULL DEFAULT '',
      personal_notes TEXT NOT NULL DEFAULT '',
      draft_statement TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, opportunity_id)
    );

    CREATE TABLE IF NOT EXISTS application_tasks (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'document',
      is_completed INTEGER NOT NULL DEFAULT 0,
      due_date TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_interactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
      prompt TEXT NOT NULL,
      response TEXT NOT NULL,
      mode TEXT NOT NULL,
      action_type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rules_opp ON eligibility_rules(opportunity_id);
    CREATE INDEX IF NOT EXISTS idx_saved_user ON saved_opportunities(user_id);
    CREATE INDEX IF NOT EXISTS idx_apps_user ON applications(user_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_app ON application_tasks(application_id);
    CREATE INDEX IF NOT EXISTS idx_ai_user ON ai_interactions(user_id);
  `);

  // Safe forward migrations for existing databases
  ensureColumn(db, "student_profiles", "age", "INTEGER");
  ensureColumn(db, "student_profiles", "annual_family_income_inr", "INTEGER");
  ensureColumn(db, "student_profiles", "district", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "student_profiles", "city_tier", "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, "opportunities", "who_can_apply", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "education_requirement_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "academic_criteria_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "age_criteria_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "income_criteria_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "location_restrictions_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "financial_benefit_type", "TEXT NOT NULL DEFAULT 'tuition_grant'");
  ensureColumn(db, "opportunities", "stipend_or_amount_label", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "application_start_date", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "opportunities", "eligible_states_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "opportunities", "eligible_courses_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "opportunities", "application_process_json", "TEXT NOT NULL DEFAULT '[]'");
}

function seedDatabase(db: SqliteDatabase) {
  const now = new Date().toISOString();

  // Remove obsolete opportunity IDs if re-seeding
  const seedIds = SEED_OPPORTUNITIES.map((o) => `'${o.id}'`).join(",");
  db.exec(`DELETE FROM opportunities WHERE id NOT IN (${seedIds})`);

  const insertOpp = db.prepare(`
    INSERT INTO opportunities (
      id, slug, title, organization, category, summary, description,
      who_can_apply, eligibility_summary, education_requirement_text,
      academic_criteria_text, age_criteria_text, income_criteria_text,
      location_restrictions_text, benefits_json, financial_benefit_type,
      stipend_or_amount_label, application_start_date, deadline, deadline_type,
      location_mode, location_label, eligible_regions_json, eligible_states_json,
      eligible_courses_json, application_process_json, official_url,
      source_name, verification_status, last_verified_at,
      required_documents_json, terminology_glossary_json, featured, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      slug = excluded.slug,
      title = excluded.title,
      organization = excluded.organization,
      category = excluded.category,
      summary = excluded.summary,
      description = excluded.description,
      who_can_apply = excluded.who_can_apply,
      eligibility_summary = excluded.eligibility_summary,
      education_requirement_text = excluded.education_requirement_text,
      academic_criteria_text = excluded.academic_criteria_text,
      age_criteria_text = excluded.age_criteria_text,
      income_criteria_text = excluded.income_criteria_text,
      location_restrictions_text = excluded.location_restrictions_text,
      benefits_json = excluded.benefits_json,
      financial_benefit_type = excluded.financial_benefit_type,
      stipend_or_amount_label = excluded.stipend_or_amount_label,
      application_start_date = excluded.application_start_date,
      deadline = excluded.deadline,
      deadline_type = excluded.deadline_type,
      location_mode = excluded.location_mode,
      location_label = excluded.location_label,
      eligible_regions_json = excluded.eligible_regions_json,
      eligible_states_json = excluded.eligible_states_json,
      eligible_courses_json = excluded.eligible_courses_json,
      application_process_json = excluded.application_process_json,
      official_url = excluded.official_url,
      source_name = excluded.source_name,
      verification_status = excluded.verification_status,
      last_verified_at = excluded.last_verified_at,
      required_documents_json = excluded.required_documents_json,
      terminology_glossary_json = excluded.terminology_glossary_json,
      featured = excluded.featured
  `);

  const deleteRulesForOpp = db.prepare(
    `DELETE FROM eligibility_rules WHERE opportunity_id = ?`
  );
  const insertRule = db.prepare(`
    INSERT INTO eligibility_rules (
      id, opportunity_id, rule_key, label, operator, expected_values_json,
      severity, explanation, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const opp of SEED_OPPORTUNITIES) {
    insertOpp.run(
      opp.id,
      opp.slug,
      opp.title,
      opp.organization,
      opp.category,
      opp.summary,
      opp.description,
      opp.whoCanApply,
      opp.eligibilitySummary,
      opp.educationRequirementText,
      opp.academicCriteriaText,
      opp.ageCriteriaText,
      opp.incomeCriteriaText,
      opp.locationRestrictionsText,
      JSON.stringify(opp.benefits),
      opp.financialBenefitType,
      opp.stipendOrAmountLabel,
      opp.applicationStartDate,
      opp.deadline,
      opp.deadlineType,
      opp.locationMode,
      opp.locationLabel,
      JSON.stringify(opp.eligibleRegions),
      JSON.stringify(opp.eligibleStates),
      JSON.stringify(opp.eligibleCourses),
      JSON.stringify(opp.applicationProcess),
      opp.officialUrl,
      opp.sourceName,
      opp.verificationStatus,
      opp.lastVerifiedAt,
      JSON.stringify(opp.requiredDocuments),
      JSON.stringify(opp.terminologyGlossary),
      opp.featured ? 1 : 0,
      now
    );

    deleteRulesForOpp.run(opp.id);
    for (const rule of opp.rules) {
      insertRule.run(
        rule.id,
        opp.id,
        rule.ruleKey,
        rule.label,
        rule.operator,
        JSON.stringify(rule.expectedValues),
        rule.severity,
        rule.explanation,
        rule.sortOrder
      );
    }
  }

  const existingDemo = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(DEMO_ACCOUNT_CREDENTIALS.email);

  if (!existingDemo) {
    const demoUserId = "user-demo-aarav";
    db.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, is_demo, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    ).run(
      demoUserId,
      DEMO_ACCOUNT_CREDENTIALS.email,
      hashPasswordSync(DEMO_ACCOUNT_CREDENTIALS.password),
      DEMO_ACCOUNT_CREDENTIALS.displayName,
      now
    );

    const p = DEFAULT_DEMO_PROFILE;
    db.prepare(
      `INSERT INTO student_profiles (
        user_id, full_name, education_level, institution, field_of_study,
        year_of_study, graduation_year, gpa_raw, gpa_scale, gpa_normalized_percent,
        age, annual_family_income_inr, country, state_region, district, city, city_tier,
        citizenship, interests_json, skills_json, opportunity_preferences_json,
        first_generation, financial_need_eligible, underrepresented_stem,
        remote_only, onboarding_completed, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      demoUserId,
      p.fullName,
      p.educationLevel,
      p.institution,
      p.fieldOfStudy,
      p.yearOfStudy,
      p.graduationYear,
      p.gpaRaw,
      p.gpaScale,
      p.gpaNormalizedPercent,
      p.age,
      p.annualFamilyIncomeInr,
      p.country,
      p.stateRegion,
      p.district,
      p.city,
      p.cityTier,
      p.citizenship,
      JSON.stringify(p.interests),
      JSON.stringify(p.skills),
      JSON.stringify(p.opportunityPreferences),
      p.firstGeneration === null ? null : p.firstGeneration ? 1 : 0,
      p.financialNeedEligible === null ? null : p.financialNeedEligible ? 1 : 0,
      p.underrepresentedStem === null ? null : p.underrepresentedStem ? 1 : 0,
      p.remoteOnly ? 1 : 0,
      1,
      now
    );

    const insertSaved = db.prepare(
      `INSERT OR IGNORE INTO saved_opportunities (id, user_id, opportunity_id, notes, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    insertSaved.run(
      "saved-demo-1",
      demoUserId,
      "opp-meritbridge-stem-2027",
      "Strong match — verify bonafide certificate with college registrar before Dec 12.",
      now
    );
    insertSaved.run(
      "saved-demo-2",
      demoUserId,
      "opp-pragati-state-polytechnic-grant",
      "Maharashtra state grant — add annual household income details in profile to confirm.",
      now
    );
    insertSaved.run(
      "saved-demo-3",
      demoUserId,
      "opp-civicpulse-internship-2027",
      "Deadline is Dec 10 — prioritize resume & GitHub repo link.",
      now
    );

    const app1Id = "app-demo-1";
    db.prepare(
      `INSERT OR IGNORE INTO applications (
        id, user_id, opportunity_id, status, priority, target_submission_date,
        submitted_at, outcome_notes, personal_notes, draft_statement, updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, '', ?, ?, ?, ?)`
    ).run(
      app1Id,
      demoUserId,
      "opp-civicpulse-internship-2027",
      "preparing",
      "high",
      "2026-12-07",
      "Focus on civic accessibility API work from last semester's open-source project.",
      "I am applying to CivicPulse Labs to contribute engineering skills toward resilient, accessible civic tools.",
      now,
      now
    );

    const insertTask = db.prepare(
      `INSERT OR IGNORE INTO application_tasks (
        id, application_id, user_id, title, category, is_completed, due_date, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertTask.run(
      "task-demo-1",
      app1Id,
      demoUserId,
      "1-page technical resume (PDF)",
      "document",
      1,
      "2026-12-03",
      1,
      now
    );
    insertTask.run(
      "task-demo-2",
      app1Id,
      demoUserId,
      "Link to 1 code repository or academic project",
      "verification",
      1,
      "2026-12-04",
      2,
      now
    );
    insertTask.run(
      "task-demo-3",
      app1Id,
      demoUserId,
      "Short response on a civic problem you would solve with data",
      "essay",
      0,
      "2026-12-06",
      3,
      now
    );

    const app2Id = "app-demo-2";
    db.prepare(
      `INSERT OR IGNORE INTO applications (
        id, user_id, opportunity_id, status, priority, target_submission_date,
        submitted_at, outcome_notes, personal_notes, draft_statement, updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, '', ?, '', ?, ?)`
    ).run(
      app2Id,
      demoUserId,
      "opp-meritbridge-stem-2027",
      "in_review",
      "high",
      "2026-12-14",
      "Registrar promised bonafide letter by Friday.",
      now,
      now
    );

    insertTask.run(
      "task-demo-4",
      app2Id,
      demoUserId,
      "Latest semester marksheets / provisional academic transcript",
      "document",
      1,
      "2026-12-05",
      1,
      now
    );
    insertTask.run(
      "task-demo-5",
      app2Id,
      demoUserId,
      "Bonafide current enrollment letter from college registrar",
      "verification",
      0,
      "2026-12-08",
      2,
      now
    );
    insertTask.run(
      "task-demo-6",
      app2Id,
      demoUserId,
      "First-generation family education self-declaration",
      "document",
      1,
      "2026-12-08",
      3,
      now
    );
    insertTask.run(
      "task-demo-7",
      app2Id,
      demoUserId,
      "500-word personal statement on academic goals",
      "essay",
      0,
      "2026-12-12",
      4,
      now
    );
  }
}

function initExtendedSchema(db: SqliteDatabase) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'cream',
      language TEXT NOT NULL DEFAULT 'en',
      deadline_reminder_days INTEGER NOT NULL DEFAULT 7,
      email_notifications_enabled INTEGER NOT NULL DEFAULT 1,
      in_app_reminders_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS application_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      application_id TEXT REFERENCES applications(id) ON DELETE SET NULL,
      opportunity_id TEXT,
      doc_type_key TEXT NOT NULL,
      label TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_key TEXT NOT NULL,
      consent_given INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS application_timeline (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recently_viewed (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      viewed_at TEXT NOT NULL,
      PRIMARY KEY (user_id, opportunity_id)
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      category TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      rating INTEGER NOT NULL DEFAULT 5,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      page_path TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dismissed_notifications (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notif_key TEXT NOT NULL,
      dismissed_at TEXT NOT NULL,
      PRIMARY KEY (user_id, notif_key)
    );
  `);

  ensureColumn(db, "applications", "reference_id", "TEXT");
  ensureColumn(
    db,
    "applications",
    "applicant_snapshot_json",
    "TEXT NOT NULL DEFAULT ''"
  );
  ensureColumn(
    db,
    "applications",
    "answers_json",
    "TEXT NOT NULL DEFAULT '{}'"
  );
  ensureColumn(
    db,
    "applications",
    "consent_confirmed",
    "INTEGER NOT NULL DEFAULT 0"
  );
  ensureColumn(db, "applications", "submitted_type", "TEXT");
  ensureColumn(db, "applications", "external_opened_at", "TEXT");
  ensureColumn(db, "application_tasks", "linked_document_id", "TEXT");
}

export function getDb(): SqliteDatabase {
  const dbPath = getResolvedDbPath();
  if (globalForDb.__nayoraDb && globalForDb.__nayoraDbPath === dbPath) {
    return globalForDb.__nayoraDb;
  }

  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  initSchema(db);
  initExtendedSchema(db);
  seedDatabase(db);

  globalForDb.__nayoraDb = db;
  globalForDb.__nayoraDbPath = dbPath;
  return db;
}

export function resetDbCacheForTests() {
  if (globalForDb.__nayoraDb) {
    try {
      globalForDb.__nayoraDb.close();
    } catch {
      // ignore close errors in test teardown
    }
  }
  globalForDb.__nayoraDb = undefined;
  globalForDb.__nayoraDbPath = undefined;
}

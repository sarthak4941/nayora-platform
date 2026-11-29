import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  canEnsureWritableDir,
  getDb,
  getDbStorageInfo,
  hashPasswordSync,
  isServerlessRuntime,
  verifyPasswordSync,
} from "./db.ts";
import {
  evaluateEligibility,
  normalizeGpaToPercent,
} from "./eligibility.ts";
import { getOpportunityLifecycleStatus } from "./india-data.ts";
import { isDocumentExpired } from "./document-matcher.ts";
import {
  createPersistedNotification,
  getTodayIsoDate,
} from "./notifications.ts";
import { getOpportunityEnrichment } from "./opportunity-enrichment.ts";
import { DEMO_ACCOUNT_CREDENTIALS } from "./seed-data.ts";
import { signDocumentAccessToken } from "./session-token.ts";
import {
  decryptPrivateBuffer,
  deleteFromVercelBlob,
  downloadEncryptedFromVercelBlob,
  encryptPrivateBuffer,
  isVercelBlobConfigured,
  uploadEncryptedToVercelBlob,
  writeEncryptedFileLocal,
} from "./storage.ts";
import type {
  ApplicantSnapshot,
  ApplicationDocumentRecord,
  ApplicationPriority,
  ApplicationRecord,
  ApplicationStatus,
  ApplicationTask,
  ApplicationTimelineEvent,
  CityTier,
  CopilotMessageRecord,
  DocumentExtractedFields,
  EducationLevel,
  EligibilityEvaluation,
  EligibilityRule,
  FinancialBenefitType,
  GpaScale,
  InAppNotification,
  Opportunity,
  OpportunityCategory,
  RecentlyViewedItem,
  SavedOpportunityItem,
  SearchHistoryItem,
  StudentProfile,
  TaskCategory,
  UserAccount,
  UserFeedbackRecord,
  UserPreferences,
} from "../types/index.ts";

function parseJsonObject<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as T)
      : fallback;
  } catch {
    return fallback;
  }
}

function parseJsonArray<T>(raw: unknown, fallback: T[] = []): T[] {
  if (typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function mapRuleRow(row: Record<string, unknown>): EligibilityRule {
  let expectedValues: EligibilityRule["expectedValues"] = [];
  try {
    expectedValues = JSON.parse(String(row.expected_values_json));
  } catch {
    expectedValues = [];
  }
  return {
    id: String(row.id),
    opportunityId: String(row.opportunity_id),
    ruleKey: row.rule_key as EligibilityRule["ruleKey"],
    label: String(row.label),
    operator: row.operator as EligibilityRule["operator"],
    expectedValues,
    severity: row.severity as EligibilityRule["severity"],
    explanation: String(row.explanation),
    sortOrder: Number(row.sort_order),
  };
}

function mapOpportunityRow(
  row: Record<string, unknown>,
  rules: EligibilityRule[],
  indexHint = 0
): Opportunity {
  const id = String(row.id);
  const category = row.category as OpportunityCategory;
  const financialBenefitType =
    (row.financial_benefit_type as FinancialBenefitType) || "tuition_grant";
  const eligibleCourses = parseJsonArray<string>(row.eligible_courses_json);
  const requiredDocuments = parseJsonArray<string>(row.required_documents_json);

  const enrichment = getOpportunityEnrichment({
    id,
    category,
    financialBenefitType,
    eligibleCourses,
    requiredDocuments,
    indexHint,
  });

  const verificationStatus: Opportunity["verificationStatus"] =
    row.verification_status === "verified_source" ||
    row.verification_status === "unverified" ||
    row.verification_status === "expired"
      ? row.verification_status
      : "demonstration_record";

  return {
    id,
    slug: String(row.slug),
    title: String(row.title),
    organization: String(row.organization),
    category,
    summary: String(row.summary),
    description: String(row.description),
    whoCanApply: String(row.who_can_apply ?? ""),
    eligibilitySummary: String(row.eligibility_summary),
    educationRequirementText: String(row.education_requirement_text ?? ""),
    academicCriteriaText: String(row.academic_criteria_text ?? ""),
    ageCriteriaText: String(row.age_criteria_text ?? ""),
    incomeCriteriaText: String(row.income_criteria_text ?? ""),
    locationRestrictionsText: String(row.location_restrictions_text ?? ""),
    benefits: parseJsonArray<string>(row.benefits_json),
    financialBenefitType,
    stipendOrAmountLabel: String(row.stipend_or_amount_label ?? ""),
    applicationStartDate: String(row.application_start_date ?? ""),
    deadline: String(row.deadline),
    deadlineType: row.deadline_type as "fixed" | "rolling",
    locationMode: row.location_mode as Opportunity["locationMode"],
    locationLabel: String(row.location_label),
    eligibleRegions: parseJsonArray<string>(row.eligible_regions_json),
    eligibleStates: parseJsonArray<string>(row.eligible_states_json),
    eligibleCourses,
    applicationProcess: parseJsonArray<string>(row.application_process_json),
    officialUrl: String(row.official_url),
    sourceName: String(row.source_name),
    sourceUrl: String(row.source_url || row.official_url || ""),
    sourceType:
      (row.source_type as Opportunity["sourceType"]) || "seed",
    sourceId: row.source_id ? String(row.source_id) : null,
    opportunityStatus:
      (row.opportunity_status as Opportunity["opportunityStatus"]) || "open",
    verificationStatus,
    lastVerifiedAt: String(row.last_verified_at),
    requiredDocuments,
    terminologyGlossary: parseJsonArray(row.terminology_glossary_json),
    featured: Number(row.featured) === 1,
    isPublished:
      row.is_published === undefined ? true : Number(row.is_published) === 1,
    rules,
    ...enrichment,
    publishedAt: row.published_at
      ? String(row.published_at)
      : enrichment.publishedAt,
  };
}

function mapProfileRow(row: Record<string, unknown>): StudentProfile {
  return {
    userId: String(row.user_id),
    fullName: String(row.full_name ?? ""),
    phone: String(row.phone ?? ""),
    profileConfirmedAt: row.profile_confirmed_at
      ? String(row.profile_confirmed_at)
      : null,
    educationLevel: (row.education_level as EducationLevel | "") ?? "",
    institution: String(row.institution ?? ""),
    fieldOfStudy: String(row.field_of_study ?? ""),
    yearOfStudy: String(row.year_of_study ?? ""),
    graduationYear:
      row.graduation_year === null || row.graduation_year === undefined
        ? null
        : Number(row.graduation_year),
    gpaRaw:
      row.gpa_raw === null || row.gpa_raw === undefined
        ? null
        : Number(row.gpa_raw),
    gpaScale: (row.gpa_scale as GpaScale) ?? "10.0",
    gpaNormalizedPercent:
      row.gpa_normalized_percent === null ||
      row.gpa_normalized_percent === undefined
        ? null
        : Number(row.gpa_normalized_percent),
    age:
      row.age === null || row.age === undefined ? null : Number(row.age),
    annualFamilyIncomeInr:
      row.annual_family_income_inr === null ||
      row.annual_family_income_inr === undefined
        ? null
        : Number(row.annual_family_income_inr),
    country: String(row.country ?? "India"),
    stateRegion: String(row.state_region ?? ""),
    district: String(row.district ?? ""),
    city: String(row.city ?? ""),
    cityTier: (row.city_tier as CityTier | "") ?? "",
    citizenship: String(row.citizenship ?? "India"),
    interests: parseJsonArray<string>(row.interests_json),
    skills: parseJsonArray<string>(row.skills_json),
    opportunityPreferences: parseJsonArray<OpportunityCategory>(
      row.opportunity_preferences_json
    ),
    firstGeneration:
      row.first_generation === null || row.first_generation === undefined
        ? null
        : Number(row.first_generation) === 1,
    financialNeedEligible:
      row.financial_need_eligible === null ||
      row.financial_need_eligible === undefined
        ? null
        : Number(row.financial_need_eligible) === 1,
    underrepresentedStem:
      row.underrepresented_stem === null ||
      row.underrepresented_stem === undefined
        ? null
        : Number(row.underrepresented_stem) === 1,
    remoteOnly: Number(row.remote_only) === 1,
    onboardingCompleted: Number(row.onboarding_completed) === 1,
    updatedAt: String(row.updated_at),
  };
}

export function getAllOpportunities(includeUnpublished = false): Opportunity[] {
  const db = getDb();
  const oppRows = includeUnpublished
    ? db
        .prepare(`SELECT * FROM opportunities ORDER BY featured DESC, deadline ASC`)
        .all()
    : db
        .prepare(
          `SELECT * FROM opportunities WHERE COALESCE(is_published, 1) = 1 ORDER BY featured DESC, deadline ASC`
        )
        .all();
  const ruleRows = db
    .prepare(`SELECT * FROM eligibility_rules ORDER BY sort_order ASC`)
    .all();

  const rulesByOpp = new Map<string, EligibilityRule[]>();
  for (const r of ruleRows) {
    const mapped = mapRuleRow(r);
    const list = rulesByOpp.get(mapped.opportunityId) ?? [];
    list.push(mapped);
    rulesByOpp.set(mapped.opportunityId, list);
  }

  return oppRows.map((row) =>
    mapOpportunityRow(row, rulesByOpp.get(String(row.id)) ?? [])
  );
}

export function getOpportunityBySlugOrId(slugOrId: string): Opportunity | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM opportunities WHERE slug = ? OR id = ?`)
    .get(slugOrId, slugOrId);
  if (!row) return null;

  const ruleRows = db
    .prepare(
      `SELECT * FROM eligibility_rules WHERE opportunity_id = ? ORDER BY sort_order ASC`
    )
    .all(String(row.id));
  return mapOpportunityRow(row, ruleRows.map(mapRuleRow));
}

export function getProfileByUserId(userId: string): StudentProfile | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM student_profiles WHERE user_id = ?`)
    .get(userId);
  return row ? mapProfileRow(row) : null;
}

export interface UpsertProfileInput {
  fullName: string;
  phone?: string;
  educationLevel: EducationLevel | "";
  institution: string;
  fieldOfStudy: string;
  yearOfStudy: string;
  graduationYear: number | null;
  gpaRaw: number | null;
  gpaScale: GpaScale;
  age?: number | null;
  annualFamilyIncomeInr?: number | null;
  country: string;
  stateRegion: string;
  district?: string;
  city: string;
  cityTier?: CityTier | "";
  citizenship: string;
  interests: string[];
  skills: string[];
  opportunityPreferences: OpportunityCategory[];
  firstGeneration: boolean | null;
  financialNeedEligible: boolean | null;
  underrepresentedStem: boolean | null;
  remoteOnly: boolean;
  onboardingCompleted?: boolean;
}

export function upsertProfile(
  userId: string,
  input: UpsertProfileInput
): StudentProfile {
  const db = getDb();
  const now = new Date().toISOString();
  const normalizedGpa = normalizeGpaToPercent(input.gpaRaw, input.gpaScale);

  db.prepare(
    `INSERT INTO student_profiles (
      user_id, full_name, phone, profile_confirmed_at, education_level, institution, field_of_study,
      year_of_study, graduation_year, gpa_raw, gpa_scale, gpa_normalized_percent,
      age, annual_family_income_inr, country, state_region, district, city, city_tier,
      citizenship, interests_json, skills_json, opportunity_preferences_json,
      first_generation, financial_need_eligible, underrepresented_stem,
      remote_only, onboarding_completed, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      full_name = excluded.full_name,
      phone = CASE WHEN excluded.phone != '' THEN excluded.phone ELSE student_profiles.phone END,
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
    userId,
    input.fullName.trim(),
    (input.phone || "").trim(),
    now,
    input.educationLevel,
    input.institution.trim(),
    input.fieldOfStudy.trim(),
    input.yearOfStudy.trim(),
    input.graduationYear,
    input.gpaRaw,
    input.gpaScale,
    normalizedGpa,
    input.age ?? null,
    input.annualFamilyIncomeInr ?? null,
    input.country.trim(),
    input.stateRegion.trim(),
    (input.district || "").trim(),
    input.city.trim(),
    input.cityTier || "",
    input.citizenship.trim(),
    JSON.stringify(input.interests.map((x) => x.trim()).filter(Boolean)),
    JSON.stringify(input.skills.map((x) => x.trim()).filter(Boolean)),
    JSON.stringify(input.opportunityPreferences),
    input.firstGeneration === null ? null : input.firstGeneration ? 1 : 0,
    input.financialNeedEligible === null
      ? null
      : input.financialNeedEligible
        ? 1
        : 0,
    input.underrepresentedStem === null
      ? null
      : input.underrepresentedStem
        ? 1
        : 0,
    input.remoteOnly ? 1 : 0,
    input.onboardingCompleted === false ? 0 : 1,
    now
  );

  if (input.fullName.trim()) {
    db.prepare(`UPDATE users SET display_name = ? WHERE id = ?`).run(
      input.fullName.trim(),
      userId
    );
  }

  const saved = getProfileByUserId(userId);
  if (!saved) {
    throw new Error("Failed to load saved student profile");
  }
  return saved;
}

export function getUserByEmail(email: string): UserAccount | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(email.trim().toLowerCase());
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: row.role === "admin" ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export function getUserByPhone(phone: string): UserAccount | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM users WHERE phone = ?`)
    .get(phone.trim());
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: row.role === "admin" ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export function createVerifiedOtpUser(params: {
  email?: string | null;
  phone?: string | null;
  displayName: string;
  verifiedChannel: "email" | "sms";
}): UserAccount {
  const db = getDb();
  const normalizedPhone = params.phone?.trim() || null;
  const rawEmail = params.email?.trim().toLowerCase() || "";
  const synthesizedEmail = normalizedPhone
    ? `mobile.${normalizedPhone.replace(/^\+/, "")}@phone.nayora.local`
    : "";
  const normalizedEmail = rawEmail || synthesizedEmail;

  if (!normalizedEmail) {
    throw new Error("CONTACT_REQUIRED");
  }

  const existingByEmail = db
    .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normalizedEmail);
  if (existingByEmail) {
    throw new Error("EMAIL_EXISTS");
  }

  if (normalizedPhone) {
    const existingByPhone = db
      .prepare(`SELECT id FROM users WHERE phone = ?`)
      .get(normalizedPhone);
    if (existingByPhone) {
      throw new Error("PHONE_EXISTS");
    }
  }

  const id = `user-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const cleanName =
    params.displayName.trim() ||
    (rawEmail ? rawEmail.split("@")[0] : normalizedPhone || "Student");
  const emailVerifiedAt = params.verifiedChannel === "email" ? now : null;
  const phoneVerifiedAt = params.verifiedChannel === "sms" ? now : null;
  const fallbackSecretPass = crypto.randomBytes(24).toString("hex");

  db.prepare(
    `INSERT INTO users (id, email, phone, password_hash, display_name, is_demo, email_verified_at, phone_verified_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(
    id,
    normalizedEmail,
    normalizedPhone,
    hashPasswordSync(fallbackSecretPass),
    cleanName,
    emailVerifiedAt,
    phoneVerifiedAt,
    now
  );

  return {
    id,
    email: normalizedEmail,
    phone: normalizedPhone,
    displayName: cleanName,
    isDemo: false,
    emailVerified: Boolean(emailVerifiedAt),
    phoneVerified: Boolean(phoneVerifiedAt),
    role: "student",
    createdAt: now,
  };
}

export function markUserOtpVerified(
  userId: string,
  channel: "email" | "sms"
): UserAccount | null {
  const db = getDb();
  const now = new Date().toISOString();
  if (channel === "email") {
    db.prepare(
      `UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?`
    ).run(now, userId);
  } else {
    db.prepare(
      `UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, ?) WHERE id = ?`
    ).run(now, userId);
  }
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: row.role === "admin" ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export function createUserAccount(
  email: string,
  password: string,
  displayName: string
): UserAccount {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const existing = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(normalizedEmail);
  if (existing) {
    throw new Error("EMAIL_EXISTS");
  }

  const id = `user-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, email, password_hash, display_name, is_demo, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    normalizedEmail,
    hashPasswordSync(password),
    displayName.trim() || normalizedEmail.split("@")[0],
    now
  );

  return {
    id,
    email: normalizedEmail,
    phone: null,
    displayName: displayName.trim() || normalizedEmail.split("@")[0],
    isDemo: false,
    emailVerified: false,
    phoneVerified: false,
    role: "student",
    createdAt: now,
  };
}

export function promoteUserRole(
  userId: string,
  role: "student" | "admin"
): boolean {
  const db = getDb();
  const res = db
    .prepare(`UPDATE users SET role = ? WHERE id = ?`)
    .run(role, userId);
  return Number(res.changes) > 0;
}

export function authenticateUser(
  email: string,
  password: string
): UserAccount | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(email.trim().toLowerCase());
  if (!row) return null;
  if (!verifyPasswordSync(password, String(row.password_hash))) {
    return null;
  }
  return {
    id: String(row.id),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: row.role === "admin" ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export function getDemoUserAccount(): UserAccount {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(DEMO_ACCOUNT_CREDENTIALS.email);
  if (!row) {
    throw new Error("Demo account missing from seeded database");
  }
  return {
    id: String(row.id),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    displayName: String(row.display_name),
    isDemo: Number(row.is_demo) === 1,
    emailVerified: Boolean(row.email_verified_at),
    phoneVerified: Boolean(row.phone_verified_at),
    role: row.role === "admin" ? "admin" : "student",
    createdAt: String(row.created_at),
  };
}

export function listSavedOpportunities(userId: string): SavedOpportunityItem[] {
  const db = getDb();
  const savedRows = db
    .prepare(
      `SELECT * FROM saved_opportunities WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId);
  const allOpps = getAllOpportunities();
  const oppMap = new Map(allOpps.map((o) => [o.id, o]));

  const items: SavedOpportunityItem[] = [];
  for (const row of savedRows) {
    const opp = oppMap.get(String(row.opportunity_id));
    if (!opp) continue;
    items.push({
      id: String(row.id),
      userId: String(row.user_id),
      opportunityId: String(row.opportunity_id),
      notes: String(row.notes ?? ""),
      createdAt: String(row.created_at),
      opportunity: opp,
    });
  }
  return items;
}

export function saveOpportunityForUser(
  userId: string,
  opportunityId: string,
  notes = ""
): SavedOpportunityItem {
  const db = getDb();
  const opp = getOpportunityBySlugOrId(opportunityId);
  if (!opp) {
    throw new Error("OPPORTUNITY_NOT_FOUND");
  }

  const existing = db
    .prepare(
      `SELECT * FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?`
    )
    .get(userId, opp.id);

  if (existing) {
    if (notes !== "") {
      db.prepare(
        `UPDATE saved_opportunities SET notes = ? WHERE id = ? AND user_id = ?`
      ).run(notes, String(existing.id), userId);
    }
    return {
      id: String(existing.id),
      userId,
      opportunityId: opp.id,
      notes: notes !== "" ? notes : String(existing.notes ?? ""),
      createdAt: String(existing.created_at),
      opportunity: opp,
    };
  }

  const id = `saved-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO saved_opportunities (id, user_id, opportunity_id, notes, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, userId, opp.id, notes, now);

  return {
    id,
    userId,
    opportunityId: opp.id,
    notes,
    createdAt: now,
    opportunity: opp,
  };
}

export function unsaveOpportunityForUser(
  userId: string,
  opportunityId: string
): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `DELETE FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?`
    )
    .run(userId, opportunityId);
  return Number(res.changes) > 0;
}

export function updateSavedOpportunityNote(
  userId: string,
  opportunityId: string,
  notes: string
): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE saved_opportunities SET notes = ? WHERE user_id = ? AND opportunity_id = ?`
    )
    .run(notes, userId, opportunityId);
  return Number(res.changes) > 0;
}

function mapTaskRow(row: Record<string, unknown>): ApplicationTask {
  return {
    id: String(row.id),
    applicationId: String(row.application_id),
    userId: String(row.user_id),
    title: String(row.title),
    category: row.category as TaskCategory,
    isCompleted: Number(row.is_completed) === 1,
    dueDate: row.due_date ? String(row.due_date) : null,
    sortOrder: Number(row.sort_order),
    linkedDocumentId: row.linked_document_id
      ? String(row.linked_document_id)
      : null,
    createdAt: String(row.created_at),
  };
}

function mapDocumentRow(row: Record<string, unknown>): ApplicationDocumentRecord {
  const id = String(row.id);
  const userId = String(row.user_id);
  const { token, exp } = signDocumentAccessToken(id, userId, 300);
  const extractedFields = parseJsonObject<DocumentExtractedFields | null>(
    row.extracted_fields_json,
    null
  );
  const confirmedFields = parseJsonObject<DocumentExtractedFields | null>(
    row.confirmed_fields_json,
    null
  );

  return {
    id,
    userId,
    applicationId: row.application_id ? String(row.application_id) : null,
    opportunityId: row.opportunity_id ? String(row.opportunity_id) : null,
    docTypeKey: String(row.doc_type_key),
    label: String(row.label),
    fileName: String(row.file_name),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    consentGiven: Number(row.consent_given) === 1,
    verificationStatus:
      row.verification_status === "confirmed" ||
      row.verification_status === "rejected"
        ? row.verification_status
        : "pending_confirmation",
    expiryDate: row.expiry_date ? String(row.expiry_date) : null,
    extractedFields:
      extractedFields && Object.keys(extractedFields).length > 0
        ? extractedFields
        : null,
    confirmedFields:
      confirmedFields && Object.keys(confirmedFields).length > 0
        ? confirmedFields
        : null,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
    providerScope: String(row.provider_scope ?? "general"),
    storageProvider:
      row.storage_provider === "vercel_blob_encrypted" ||
      row.storage_provider === "db_encrypted"
        ? row.storage_provider
        : "local_encrypted",
    checksumSha256: String(row.checksum_sha256 ?? ""),
    signedUrl: `/api/documents/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}&exp=${exp}`,
    createdAt: String(row.created_at),
  };
}

function mapTimelineRow(row: Record<string, unknown>): ApplicationTimelineEvent {
  return {
    id: String(row.id),
    applicationId: String(row.application_id),
    userId: String(row.user_id),
    eventType: String(row.event_type),
    description: String(row.description),
    createdAt: String(row.created_at),
  };
}

export function listApplications(userId: string): ApplicationRecord[] {
  const db = getDb();
  const appRows = db
    .prepare(
      `SELECT * FROM applications WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(userId);
  const taskRows = db
    .prepare(
      `SELECT * FROM application_tasks WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC`
    )
    .all(userId);
  const docRows = db
    .prepare(
      `SELECT * FROM application_documents WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId);
  const timelineRows = db
    .prepare(
      `SELECT * FROM application_timeline WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId);

  const tasksByApp = new Map<string, ApplicationTask[]>();
  for (const t of taskRows) {
    const mapped = mapTaskRow(t);
    const list = tasksByApp.get(mapped.applicationId) ?? [];
    list.push(mapped);
    tasksByApp.set(mapped.applicationId, list);
  }

  const docsByApp = new Map<string, ApplicationDocumentRecord[]>();
  for (const d of docRows) {
    const mapped = mapDocumentRow(d);
    if (!mapped.applicationId) continue;
    const list = docsByApp.get(mapped.applicationId) ?? [];
    list.push(mapped);
    docsByApp.set(mapped.applicationId, list);
  }

  const timelineByApp = new Map<string, ApplicationTimelineEvent[]>();
  for (const ev of timelineRows) {
    const mapped = mapTimelineRow(ev);
    const list = timelineByApp.get(mapped.applicationId) ?? [];
    list.push(mapped);
    timelineByApp.set(mapped.applicationId, list);
  }

  const oppMap = new Map(getAllOpportunities().map((o) => [o.id, o]));

  const records: ApplicationRecord[] = [];
  for (const row of appRows) {
    const opp = oppMap.get(String(row.opportunity_id));
    if (!opp) continue;
    const appId = String(row.id);
    const rawSnapshot = parseJsonObject<ApplicantSnapshot | null>(
      row.applicant_snapshot_json,
      null
    );
    records.push({
      id: appId,
      userId: String(row.user_id),
      opportunityId: opp.id,
      status: row.status as ApplicationStatus,
      priority: row.priority as ApplicationPriority,
      targetSubmissionDate: row.target_submission_date
        ? String(row.target_submission_date)
        : null,
      submittedAt: row.submitted_at ? String(row.submitted_at) : null,
      outcomeNotes: String(row.outcome_notes ?? ""),
      personalNotes: String(row.personal_notes ?? ""),
      draftStatement: String(row.draft_statement ?? ""),
      referenceId: row.reference_id ? String(row.reference_id) : null,
      applicantSnapshot: rawSnapshot,
      answers: parseJsonObject<Record<string, string>>(row.answers_json, {}),
      consentConfirmed: Number(row.consent_confirmed ?? 0) === 1,
      submittedType:
        row.submitted_type === "internal_nayora" ||
        row.submitted_type === "external_portal"
          ? row.submitted_type
          : null,
      externalOpenedAt: row.external_opened_at
        ? String(row.external_opened_at)
        : null,
      updatedAt: String(row.updated_at),
      createdAt: String(row.created_at),
      opportunity: opp,
      tasks: tasksByApp.get(appId) ?? [],
      documents: docsByApp.get(appId) ?? [],
      timeline: timelineByApp.get(appId) ?? [],
    });
  }
  return records;
}

export function getApplicationForUser(
  userId: string,
  applicationId: string
): ApplicationRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM applications WHERE id = ? AND user_id = ?`)
    .get(applicationId, userId);
  if (!row) return null;

  const opp = getOpportunityBySlugOrId(String(row.opportunity_id));
  if (!opp) return null;

  const tasks = db
    .prepare(
      `SELECT * FROM application_tasks WHERE application_id = ? AND user_id = ? ORDER BY sort_order ASC, created_at ASC`
    )
    .all(applicationId, userId)
    .map(mapTaskRow);

  const documents = db
    .prepare(
      `SELECT * FROM application_documents WHERE application_id = ? AND user_id = ? ORDER BY created_at DESC`
    )
    .all(applicationId, userId)
    .map(mapDocumentRow);

  const timeline = db
    .prepare(
      `SELECT * FROM application_timeline WHERE application_id = ? AND user_id = ? ORDER BY created_at DESC`
    )
    .all(applicationId, userId)
    .map(mapTimelineRow);

  return {
    id: String(row.id),
    userId: String(row.user_id),
    opportunityId: opp.id,
    status: row.status as ApplicationStatus,
    priority: row.priority as ApplicationPriority,
    targetSubmissionDate: row.target_submission_date
      ? String(row.target_submission_date)
      : null,
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    outcomeNotes: String(row.outcome_notes ?? ""),
    personalNotes: String(row.personal_notes ?? ""),
    draftStatement: String(row.draft_statement ?? ""),
    referenceId: row.reference_id ? String(row.reference_id) : null,
    applicantSnapshot: parseJsonObject<ApplicantSnapshot | null>(
      row.applicant_snapshot_json,
      null
    ),
    answers: parseJsonObject<Record<string, string>>(row.answers_json, {}),
    consentConfirmed: Number(row.consent_confirmed ?? 0) === 1,
    submittedType:
      row.submitted_type === "internal_nayora" ||
      row.submitted_type === "external_portal"
        ? row.submitted_type
        : null,
    externalOpenedAt: row.external_opened_at
      ? String(row.external_opened_at)
      : null,
    updatedAt: String(row.updated_at),
    createdAt: String(row.created_at),
    opportunity: opp,
    tasks,
    documents,
    timeline,
  };
}

export function createOrGetApplication(
  userId: string,
  opportunityId: string,
  priority: ApplicationPriority = "medium"
): ApplicationRecord {
  const db = getDb();
  const opp = getOpportunityBySlugOrId(opportunityId);
  if (!opp) {
    throw new Error("OPPORTUNITY_NOT_FOUND");
  }

  const existing = db
    .prepare(
      `SELECT id FROM applications WHERE user_id = ? AND opportunity_id = ?`
    )
    .get(userId, opp.id);

  if (existing) {
    const found = getApplicationForUser(userId, String(existing.id));
    if (found) return found;
  }

  const id = `app-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const targetDate = opp.deadlineType === "fixed" ? opp.deadline : null;

  db.prepare(
    `INSERT INTO applications (
      id, user_id, opportunity_id, status, priority, target_submission_date,
      submitted_at, outcome_notes, personal_notes, draft_statement, updated_at, created_at
    ) VALUES (?, ?, ?, 'preparing', ?, ?, NULL, '', '', '', ?, ?)`
  ).run(id, userId, opp.id, priority, targetDate, now, now);

  const insertTask = db.prepare(
    `INSERT INTO application_tasks (
      id, application_id, user_id, title, category, is_completed, due_date, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
  );

  opp.requiredDocuments.forEach((doc, idx) => {
    const lower = doc.toLowerCase();
    const category: TaskCategory =
      lower.includes("statement") ||
      lower.includes("essay") ||
      lower.includes("proposal") ||
      lower.includes("reflection")
        ? "essay"
        : lower.includes("recommendation") || lower.includes("letter")
          ? "reference"
          : lower.includes("confirmation") ||
              lower.includes("verification") ||
              lower.includes("attestation")
            ? "verification"
            : "document";
    insertTask.run(
      `task-${crypto.randomUUID()}`,
      id,
      userId,
      doc,
      category,
      targetDate,
      idx + 1,
      now
    );
  });

  addApplicationTimelineEvent(
    userId,
    id,
    "application_started",
    `Created application tracker & ${opp.requiredDocuments.length}-step document checklist for ${opp.title}.`
  );

  const created = getApplicationForUser(userId, id);
  if (!created) {
    throw new Error("Failed to create application");
  }
  return created;
}

export function updateApplicationForUser(
  userId: string,
  applicationId: string,
  patch: Partial<{
    status: ApplicationStatus;
    priority: ApplicationPriority;
    targetSubmissionDate: string | null;
    outcomeNotes: string;
    personalNotes: string;
    draftStatement: string;
    referenceId: string | null;
  }>
): ApplicationRecord | null {
  const db = getDb();
  const current = getApplicationForUser(userId, applicationId);
  if (!current) return null;

  const nextStatus = patch.status ?? current.status;
  const submittedAt =
    nextStatus === "submitted" && !current.submittedAt
      ? new Date().toISOString()
      : current.submittedAt;
  const nextRef =
    patch.referenceId !== undefined
      ? patch.referenceId
      : (current.referenceId ?? null);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE applications SET
      status = ?,
      priority = ?,
      target_submission_date = ?,
      submitted_at = ?,
      reference_id = ?,
      outcome_notes = ?,
      personal_notes = ?,
      draft_statement = ?,
      updated_at = ?
    WHERE id = ? AND user_id = ?`
  ).run(
    nextStatus,
    patch.priority ?? current.priority,
    patch.targetSubmissionDate !== undefined
      ? patch.targetSubmissionDate
      : current.targetSubmissionDate,
    submittedAt,
    nextRef,
    patch.outcomeNotes !== undefined
      ? patch.outcomeNotes
      : current.outcomeNotes,
    patch.personalNotes !== undefined
      ? patch.personalNotes
      : current.personalNotes,
    patch.draftStatement !== undefined
      ? patch.draftStatement
      : current.draftStatement,
    now,
    applicationId,
    userId
  );

  if (nextStatus !== current.status) {
    const niceStatus = nextStatus.replace(/_/g, " ");
    addApplicationTimelineEvent(
      userId,
      applicationId,
      "status_changed",
      `Application status updated from "${current.status.replace(/_/g, " ")}" to "${niceStatus}"${nextRef ? ` (Ref: ${nextRef})` : ""}.`
    );
    createPersistedNotification({
      userId,
      dedupeKey: `app-status-${applicationId}-${nextStatus}-${now.slice(0, 16)}`,
      type: "application_update",
      title: `Application updated: ${current.opportunity.title}`,
      message: `Status changed to ${niceStatus}${nextRef ? ` · Reference: ${nextRef}` : ""}.`,
      href: "/applications",
      severity:
        nextStatus === "selected" || nextStatus === "accepted" || nextStatus === "submitted"
          ? "success"
          : "info",
    });
  }

  return getApplicationForUser(userId, applicationId);
}

export function confirmExternalSubmission(
  userId: string,
  applicationId: string,
  referenceId: string | null,
  notes?: string
): ApplicationRecord | null {
  const current = getApplicationForUser(userId, applicationId);
  if (!current) return null;
  const trimmedRef = referenceId?.trim() || current.referenceId || null;
  return updateApplicationForUser(userId, applicationId, {
    status: "submitted",
    referenceId: trimmedRef,
    outcomeNotes: notes !== undefined ? notes : current.outcomeNotes,
  });
}

export function deleteApplicationForUser(
  userId: string,
  applicationId: string
): boolean {
  const db = getDb();
  const res = db
    .prepare(`DELETE FROM applications WHERE id = ? AND user_id = ?`)
    .run(applicationId, userId);
  return Number(res.changes) > 0;
}

export function addTaskToApplication(
  userId: string,
  applicationId: string,
  title: string,
  category: TaskCategory = "document",
  dueDate: string | null = null
): ApplicationTask | null {
  const db = getDb();
  const app = getApplicationForUser(userId, applicationId);
  if (!app) return null;

  const maxSort = app.tasks.reduce(
    (max, t) => (t.sortOrder > max ? t.sortOrder : max),
    0
  );
  const id = `task-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO application_tasks (
      id, application_id, user_id, title, category, is_completed, due_date, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(
    id,
    applicationId,
    userId,
    title.trim(),
    category,
    dueDate,
    maxSort + 1,
    now
  );

  db.prepare(
    `UPDATE applications SET updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(now, applicationId, userId);

  const row = db
    .prepare(`SELECT * FROM application_tasks WHERE id = ? AND user_id = ?`)
    .get(id, userId);
  return row ? mapTaskRow(row) : null;
}

export function toggleApplicationTask(
  userId: string,
  taskId: string,
  isCompleted: boolean
): ApplicationTask | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM application_tasks WHERE id = ? AND user_id = ?`)
    .get(taskId, userId);
  if (!existing) return null;

  db.prepare(
    `UPDATE application_tasks SET is_completed = ? WHERE id = ? AND user_id = ?`
  ).run(isCompleted ? 1 : 0, taskId, userId);

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE applications SET updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(now, String(existing.application_id), userId);

  const updated = db
    .prepare(`SELECT * FROM application_tasks WHERE id = ? AND user_id = ?`)
    .get(taskId, userId);
  return updated ? mapTaskRow(updated) : null;
}

export function deleteApplicationTask(
  userId: string,
  taskId: string
): boolean {
  const db = getDb();
  const res = db
    .prepare(`DELETE FROM application_tasks WHERE id = ? AND user_id = ?`)
    .run(taskId, userId);
  return Number(res.changes) > 0;
}

export function listCopilotInteractions(
  userId: string,
  limit = 20
): CopilotMessageRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM ai_interactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, limit);
  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    opportunityId: row.opportunity_id ? String(row.opportunity_id) : null,
    prompt: String(row.prompt),
    response: String(row.response),
    mode: row.mode as CopilotMessageRecord["mode"],
    actionType: String(row.action_type),
    createdAt: String(row.created_at),
  }));
}

export function recordCopilotInteraction(
  userId: string,
  opportunityId: string | null,
  prompt: string,
  response: string,
  mode: CopilotMessageRecord["mode"],
  actionType: string
): CopilotMessageRecord {
  const db = getDb();
  const id = `ai-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO ai_interactions (
      id, user_id, opportunity_id, prompt, response, mode, action_type, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, opportunityId, prompt, response, mode, actionType, now);

  return {
    id,
    userId,
    opportunityId,
    prompt,
    response,
    mode,
    actionType,
    createdAt: now,
  };
}

export function clearCopilotInteractions(userId: string): boolean {
  const db = getDb();
  db.prepare(`DELETE FROM ai_interactions WHERE user_id = ?`).run(userId);
  return true;
}

export function evaluateAllOpportunitiesForProfile(
  profile: StudentProfile | null,
  opportunities?: Opportunity[]
): Array<{ opportunity: Opportunity; evaluation: EligibilityEvaluation }> {
  const opps = opportunities ?? getAllOpportunities();
  return opps.map((opportunity) => ({
    opportunity,
    evaluation: evaluateEligibility(profile, opportunity),
  }));
}

export function getUploadStorageRoot(): string {
  const configuredUploadDir = process.env.NAYORA_UPLOAD_DIR?.trim();
  if (configuredUploadDir) {
    if (path.isAbsolute(configuredUploadDir)) {
      if (canEnsureWritableDir(configuredUploadDir)) {
        return configuredUploadDir;
      }
    } else if (!isServerlessRuntime()) {
      const localUploadDir = path.join(process.cwd(), configuredUploadDir);
      if (canEnsureWritableDir(localUploadDir)) {
        return localUploadDir;
      }
    }
  }

  const { dbPath } = getDbStorageInfo();
  if (dbPath && dbPath !== ":memory:") {
    const siblingUploads = path.join(path.dirname(dbPath), "uploads");
    if (canEnsureWritableDir(siblingUploads)) {
      return siblingUploads;
    }
  }

  const tmpUploads = path.join(os.tmpdir(), "nayora-data", "uploads");
  canEnsureWritableDir(tmpUploads);
  return tmpUploads;
}

export function addApplicationTimelineEvent(
  userId: string,
  applicationId: string,
  eventType: string,
  description: string
): ApplicationTimelineEvent {
  const db = getDb();
  const id = `tl-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO application_timeline (id, application_id, user_id, event_type, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, applicationId, userId, eventType, description, now);
  return { id, applicationId, userId, eventType, description, createdAt: now };
}

export function updateApplicationWizardDraft(
  userId: string,
  applicationId: string,
  payload: {
    applicantSnapshot?: ApplicantSnapshot | null;
    answers?: Record<string, string>;
    consentConfirmed?: boolean;
    status?: ApplicationStatus;
  }
): ApplicationRecord | null {
  const db = getDb();
  const current = getApplicationForUser(userId, applicationId);
  if (!current) return null;

  const now = new Date().toISOString();
  const nextSnapshot =
    payload.applicantSnapshot !== undefined
      ? payload.applicantSnapshot
      : current.applicantSnapshot ?? null;
  const nextAnswers =
    payload.answers !== undefined ? payload.answers : current.answers ?? {};
  const nextConsent =
    payload.consentConfirmed !== undefined
      ? payload.consentConfirmed
      : current.consentConfirmed ?? false;
  const nextStatus = payload.status ?? current.status;

  db.prepare(
    `UPDATE applications SET
      applicant_snapshot_json = ?,
      answers_json = ?,
      consent_confirmed = ?,
      status = ?,
      updated_at = ?
    WHERE id = ? AND user_id = ?`
  ).run(
    nextSnapshot ? JSON.stringify(nextSnapshot) : "",
    JSON.stringify(nextAnswers),
    nextConsent ? 1 : 0,
    nextStatus,
    now,
    applicationId,
    userId
  );

  return getApplicationForUser(userId, applicationId);
}

export function submitApplicationWorkflow(
  userId: string,
  applicationId: string,
  payload: {
    mode: "internal_nayora" | "external_portal";
    applicantSnapshot: ApplicantSnapshot;
    answers: Record<string, string>;
    consentConfirmed: boolean;
  }
): {
  application: ApplicationRecord;
  referenceId: string | null;
} | null {
  const db = getDb();
  const current = getApplicationForUser(userId, applicationId);
  if (!current) return null;

  const now = new Date().toISOString();

  if (payload.mode === "internal_nayora") {
    const referenceId =
      current.referenceId ||
      `NYR-2026-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    db.prepare(
      `UPDATE applications SET
        status = 'submitted',
        submitted_at = COALESCE(submitted_at, ?),
        reference_id = ?,
        applicant_snapshot_json = ?,
        answers_json = ?,
        consent_confirmed = ?,
        submitted_type = 'internal_nayora',
        updated_at = ?
      WHERE id = ? AND user_id = ?`
    ).run(
      now,
      referenceId,
      JSON.stringify(payload.applicantSnapshot),
      JSON.stringify(payload.answers),
      payload.consentConfirmed ? 1 : 0,
      now,
      applicationId,
      userId
    );

    addApplicationTimelineEvent(
      userId,
      applicationId,
      "submitted_internal",
      `Submitted directly inside NAYORA with Reference ID ${referenceId}.`
    );

    const updated = getApplicationForUser(userId, applicationId);
    return updated ? { application: updated, referenceId } : null;
  }

  // External portal handoff: prepare packet honestly WITHOUT falsely setting status to 'submitted'
  const keepSubmittedStatuses: ApplicationStatus[] = [
    "submitted",
    "in_review",
    "shortlisted",
    "selected",
    "accepted",
  ];
  const nextStatus: ApplicationStatus = keepSubmittedStatuses.includes(
    current.status
  )
    ? current.status
    : "ready_to_apply";

  db.prepare(
    `UPDATE applications SET
      status = ?,
      applicant_snapshot_json = ?,
      answers_json = ?,
      consent_confirmed = ?,
      submitted_type = 'external_portal',
      external_opened_at = ?,
      updated_at = ?
    WHERE id = ? AND user_id = ?`
  ).run(
    nextStatus,
    JSON.stringify(payload.applicantSnapshot),
    JSON.stringify(payload.answers),
    payload.consentConfirmed ? 1 : 0,
    now,
    now,
    applicationId,
    userId
  );

  addApplicationTimelineEvent(
    userId,
    applicationId,
    "external_portal_handoff",
    `Prepared application packet and opened external portal handoff (${current.opportunity.officialUrl}).`
  );

  const updated = getApplicationForUser(userId, applicationId);
  return updated ? { application: updated, referenceId: null } : null;
}

export function listUserDocuments(
  userId: string,
  applicationId?: string
): ApplicationDocumentRecord[] {
  const db = getDb();
  const rows = applicationId
    ? db
        .prepare(
          `SELECT * FROM application_documents WHERE user_id = ? AND application_id = ? ORDER BY created_at DESC`
        )
        .all(userId, applicationId)
    : db
        .prepare(
          `SELECT * FROM application_documents WHERE user_id = ? ORDER BY created_at DESC`
        )
        .all(userId);
  return rows.map(mapDocumentRow);
}

export function createUserDocument(params: {
  userId: string;
  applicationId: string | null;
  opportunityId: string | null;
  docTypeKey: string;
  label: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  consentGiven: boolean;
  taskId?: string | null;
  extractedFields?: DocumentExtractedFields | null;
  expiryDate?: string | null;
  providerScope?: string;
  verificationStatus?: ApplicationDocumentRecord["verificationStatus"];
}): ApplicationDocumentRecord {
  const db = getDb();
  if (params.applicationId) {
    const ownedApp = db
      .prepare(`SELECT id FROM applications WHERE id = ? AND user_id = ?`)
      .get(params.applicationId, params.userId);
    if (!ownedApp) {
      throw new Error("APPLICATION_NOT_FOUND");
    }
  }

  const id = `doc-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const safeBaseName = path
    .basename(params.fileName)
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-80);
  const safeUserDir = params.userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const rootDir = getUploadStorageRoot();
  const relStorageKey = path.join(safeUserDir, `${id}-${safeBaseName}`);
  const fullPath = path.join(rootDir, relStorageKey);

  const encrypted = encryptPrivateBuffer(params.buffer);
  writeEncryptedFileLocal(fullPath, encrypted.ciphertext);

  const verificationStatus: ApplicationDocumentRecord["verificationStatus"] =
    params.verificationStatus || "pending_confirmation";
  const expiryDate =
    params.expiryDate ?? params.extractedFields?.expiryDate ?? null;
  const extractedJson = JSON.stringify(params.extractedFields ?? {});
  const confirmedFieldsJson =
    verificationStatus === "confirmed" ? extractedJson : "{}";
  const confirmedAt = verificationStatus === "confirmed" ? now : null;
  const providerScope = params.providerScope || "general";
  const storageProvider = isServerlessRuntime()
    ? "db_encrypted"
    : "local_encrypted";

  db.prepare(
    `INSERT INTO application_documents (
      id, user_id, application_id, opportunity_id, doc_type_key, label,
      file_name, mime_type, size_bytes, storage_key, consent_given,
      verification_status, expiry_date, extracted_fields_json, confirmed_fields_json,
      confirmed_at, provider_scope, storage_provider, checksum_sha256,
      encrypted_data, encryption_iv, encryption_tag, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.applicationId,
    params.opportunityId,
    params.docTypeKey,
    params.label,
    params.fileName,
    params.mimeType,
    params.buffer.byteLength,
    relStorageKey,
    params.consentGiven ? 1 : 0,
    verificationStatus,
    expiryDate,
    extractedJson,
    confirmedFieldsJson,
    confirmedAt,
    providerScope,
    storageProvider,
    encrypted.checksumSha256,
    new Uint8Array(encrypted.ciphertext),
    encrypted.ivHex,
    encrypted.tagHex,
    now
  );

  if (params.taskId) {
    db.prepare(
      `UPDATE application_tasks SET linked_document_id = ?, is_completed = 1 WHERE id = ? AND user_id = ?`
    ).run(id, params.taskId, params.userId);
  }

  if (params.applicationId) {
    addApplicationTimelineEvent(
      params.userId,
      params.applicationId,
      "document_uploaded",
      `Uploaded ${params.label} (${params.fileName}) [${verificationStatus}].`
    );
  }

  const inserted = db
    .prepare(`SELECT * FROM application_documents WHERE id = ?`)
    .get(id);
  return mapDocumentRow(inserted!);
}

export async function mirrorDocumentToVercelBlobIfConfigured(
  userId: string,
  documentId: string
): Promise<void> {
  if (!isVercelBlobConfigured()) return;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT storage_key, encrypted_data FROM application_documents WHERE id = ? AND user_id = ?`
    )
    .get(documentId, userId);
  if (!row || !row.encrypted_data) return;
  try {
    const url = await uploadEncryptedToVercelBlob(
      String(row.storage_key),
      Buffer.from(row.encrypted_data as Uint8Array)
    );
    if (url) {
      db.prepare(
        `UPDATE application_documents SET blob_url = ?, storage_provider = 'vercel_blob_encrypted' WHERE id = ? AND user_id = ?`
      ).run(url, documentId, userId);
    }
  } catch {
    // Keep encrypted SQLite/local copy intact if external Blob call fails
  }
}

export function confirmUserDocumentDetails(params: {
  userId: string;
  documentId: string;
  confirmedFields: DocumentExtractedFields;
  verificationStatus?: "confirmed" | "rejected";
  expiryDate?: string | null;
  providerScope?: string;
  label?: string;
  syncToProfile?: boolean;
}): ApplicationDocumentRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(params.documentId, params.userId);
  if (!row) return null;

  const now = new Date().toISOString();
  const nextStatus = params.verificationStatus ?? "confirmed";
  const nextExpiry =
    params.expiryDate !== undefined
      ? params.expiryDate
      : params.confirmedFields.expiryDate ??
        (row.expiry_date ? String(row.expiry_date) : null);
  const nextScope =
    params.providerScope ?? String(row.provider_scope || "general");
  const nextLabel = params.label?.trim() || String(row.label);

  db.prepare(
    `UPDATE application_documents
     SET confirmed_fields_json = ?,
         verification_status = ?,
         expiry_date = ?,
         provider_scope = ?,
         label = ?,
         confirmed_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    JSON.stringify(params.confirmedFields),
    nextStatus,
    nextExpiry,
    nextScope,
    nextLabel,
    now,
    params.documentId,
    params.userId
  );

  if (params.syncToProfile && nextStatus === "confirmed") {
    const profile = getProfileByUserId(params.userId);
    if (profile) {
      const f = params.confirmedFields;
      upsertProfile(params.userId, {
        fullName: f.fullName?.trim() || profile.fullName,
        phone: profile.phone,
        educationLevel: profile.educationLevel,
        institution: f.institution?.trim() || profile.institution,
        fieldOfStudy: profile.fieldOfStudy,
        yearOfStudy: profile.yearOfStudy,
        graduationYear: profile.graduationYear,
        gpaRaw: profile.gpaRaw,
        gpaScale: profile.gpaScale,
        age: profile.age,
        annualFamilyIncomeInr:
          f.annualIncomeInr != null
            ? f.annualIncomeInr
            : profile.annualFamilyIncomeInr,
        country: profile.country,
        stateRegion: f.stateRegion?.trim() || profile.stateRegion,
        district: profile.district,
        city: profile.city,
        cityTier: profile.cityTier,
        citizenship: profile.citizenship,
        interests: profile.interests,
        skills: profile.skills,
        opportunityPreferences: profile.opportunityPreferences,
        firstGeneration: profile.firstGeneration,
        financialNeedEligible: profile.financialNeedEligible,
        underrepresentedStem: profile.underrepresentedStem,
        remoteOnly: profile.remoteOnly,
        onboardingCompleted: profile.onboardingCompleted,
      });
    }
  }

  const updated = db
    .prepare(`SELECT * FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(params.documentId, params.userId);
  return updated ? mapDocumentRow(updated) : null;
}

export function getUserDocumentWithPath(
  userId: string,
  documentId: string
): { record: ApplicationDocumentRecord; filePath: string } | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(documentId, userId);
  if (!row) return null;

  const rootDir = path.resolve(getUploadStorageRoot());
  const resolved = path.resolve(rootDir, String(row.storage_key));
  if (!resolved.startsWith(rootDir + path.sep)) {
    return null;
  }
  return { record: mapDocumentRow(row), filePath: resolved };
}

export async function readDecryptedUserDocument(
  userId: string,
  documentId: string
): Promise<{ record: ApplicationDocumentRecord; bytes: Buffer } | null> {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(documentId, userId);
  if (!row) return null;

  const record = mapDocumentRow(row);
  const ivHex = String(row.encryption_iv ?? "");
  const tagHex = String(row.encryption_tag ?? "");

  let ciphertext: Buffer | null = null;
  if (row.encrypted_data) {
    ciphertext = Buffer.from(row.encrypted_data as Uint8Array);
  } else {
    const withPath = getUserDocumentWithPath(userId, documentId);
    if (withPath && fs.existsSync(withPath.filePath)) {
      ciphertext = fs.readFileSync(withPath.filePath);
    } else if (row.blob_url) {
      ciphertext = await downloadEncryptedFromVercelBlob(String(row.blob_url));
    }
  }

  if (!ciphertext) return null;

  if (ivHex && tagHex) {
    const plain = decryptPrivateBuffer(ciphertext, ivHex, tagHex);
    return { record, bytes: plain };
  }
  return { record, bytes: ciphertext };
}

export function attachVaultDocumentToApplication(
  userId: string,
  documentId: string,
  applicationId: string,
  docTypeKey: string,
  label: string,
  taskId?: string | null
): ApplicationDocumentRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(documentId, userId);
  if (!row) return null;
  const source = getUserDocumentWithPath(userId, documentId);
  if (!source) return null;
  const app = getApplicationForUser(userId, applicationId);
  if (!app) return null;

  let plainBuffer: Buffer = Buffer.from("");
  const ivHex = String(row.encryption_iv ?? "");
  const tagHex = String(row.encryption_tag ?? "");
  const rawBytes = row.encrypted_data
    ? Buffer.from(row.encrypted_data as Uint8Array)
    : fs.existsSync(source.filePath)
      ? fs.readFileSync(source.filePath)
      : null;

  if (rawBytes) {
    plainBuffer =
      ivHex && tagHex
        ? decryptPrivateBuffer(rawBytes, ivHex, tagHex)
        : rawBytes;
  }

  return createUserDocument({
    userId,
    applicationId,
    opportunityId: app.opportunityId,
    docTypeKey,
    label,
    fileName: source.record.fileName,
    mimeType: source.record.mimeType,
    buffer: plainBuffer,
    consentGiven: true,
    taskId,
    extractedFields: source.record.confirmedFields || source.record.extractedFields,
    expiryDate: source.record.expiryDate,
    providerScope: source.record.providerScope,
    verificationStatus: source.record.verificationStatus,
  });
}

export function deleteUserDocument(userId: string, documentId: string): boolean {
  const db = getDb();
  const rawRow = db
    .prepare(`SELECT blob_url FROM application_documents WHERE id = ? AND user_id = ?`)
    .get(documentId, userId);
  const found = getUserDocumentWithPath(userId, documentId);
  if (!found) return false;

  const res = db
    .prepare(`DELETE FROM application_documents WHERE id = ? AND user_id = ?`)
    .run(documentId, userId);

  db.prepare(
    `UPDATE application_tasks SET linked_document_id = NULL WHERE linked_document_id = ? AND user_id = ?`
  ).run(documentId, userId);

  if (Number(res.changes) > 0 && fs.existsSync(found.filePath)) {
    try {
      fs.unlinkSync(found.filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
  if (Number(res.changes) > 0 && rawRow?.blob_url) {
    void deleteFromVercelBlob(String(rawRow.blob_url));
  }
  if (found.record.applicationId) {
    addApplicationTimelineEvent(
      userId,
      found.record.applicationId,
      "document_removed",
      `Removed document ${found.record.fileName} (${found.record.label}).`
    );
  }
  return Number(res.changes) > 0;
}

export function getUserPreferences(userId: string): UserPreferences {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM user_preferences WHERE user_id = ?`)
    .get(userId);
  const now = new Date().toISOString();
  if (!row) {
    return {
      userId,
      theme: "cream",
      language: "en",
      deadlineReminderDays: 7,
      emailNotificationsEnabled: true,
      inAppRemindersEnabled: true,
      updatedAt: now,
    };
  }
  return {
    userId,
    theme:
      row.theme === "light" || row.theme === "cream" || row.theme === "dark"
        ? row.theme
        : "cream",
    language: row.language === "hi" ? "hi" : "en",
    deadlineReminderDays: Number(row.deadline_reminder_days ?? 7),
    emailNotificationsEnabled: Number(row.email_notifications_enabled ?? 1) === 1,
    inAppRemindersEnabled: Number(row.in_app_reminders_enabled ?? 1) === 1,
    updatedAt: String(row.updated_at),
  };
}

export function upsertUserPreferences(
  userId: string,
  patch: Partial<Omit<UserPreferences, "userId" | "updatedAt">>
): UserPreferences {
  const db = getDb();
  const current = getUserPreferences(userId);
  const next: UserPreferences = {
    userId,
    theme: patch.theme ?? current.theme,
    language: patch.language ?? current.language,
    deadlineReminderDays:
      patch.deadlineReminderDays !== undefined
        ? Math.min(30, Math.max(1, Math.round(patch.deadlineReminderDays)))
        : current.deadlineReminderDays,
    emailNotificationsEnabled:
      patch.emailNotificationsEnabled ?? current.emailNotificationsEnabled,
    inAppRemindersEnabled:
      patch.inAppRemindersEnabled ?? current.inAppRemindersEnabled,
    updatedAt: new Date().toISOString(),
  };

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
    userId,
    next.theme,
    next.language,
    next.deadlineReminderDays,
    next.emailNotificationsEnabled ? 1 : 0,
    next.inAppRemindersEnabled ? 1 : 0,
    next.updatedAt
  );

  return next;
}

export function recordRecentlyViewed(
  userId: string,
  opportunityId: string
): void {
  const db = getDb();
  const opp = getOpportunityBySlugOrId(opportunityId);
  if (!opp) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO recently_viewed (user_id, opportunity_id, viewed_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, opportunity_id) DO UPDATE SET viewed_at = excluded.viewed_at`
  ).run(userId, opp.id, now);
}

export function listRecentlyViewed(
  userId: string,
  limit = 6
): RecentlyViewedItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM recently_viewed WHERE user_id = ? ORDER BY viewed_at DESC LIMIT ?`
    )
    .all(userId, limit);
  const oppMap = new Map(getAllOpportunities().map((o) => [o.id, o]));
  const items: RecentlyViewedItem[] = [];
  for (const row of rows) {
    const opp = oppMap.get(String(row.opportunity_id));
    if (opp) {
      items.push({
        opportunityId: opp.id,
        viewedAt: String(row.viewed_at),
        opportunity: opp,
      });
    }
  }
  return items;
}

export function recordSearchHistory(
  userId: string,
  query: string,
  category?: string | null
): void {
  const clean = query.trim();
  if (clean.length < 2) return;
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `DELETE FROM search_history WHERE user_id = ? AND LOWER(query) = LOWER(?)`
  ).run(userId, clean);
  db.prepare(
    `INSERT INTO search_history (id, user_id, query, category, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    `sh-${crypto.randomUUID()}`,
    userId,
    clean.slice(0, 120),
    category || null,
    now
  );
}

export function listSearchHistory(
  userId: string,
  limit = 8
): SearchHistoryItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, limit);
  return rows.map((row) => ({
    id: String(row.id),
    query: String(row.query),
    category: row.category ? String(row.category) : null,
    createdAt: String(row.created_at),
  }));
}

export function clearSearchHistory(userId: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM search_history WHERE user_id = ?`).run(userId);
}

export function submitUserFeedback(params: {
  userId: string | null;
  rating: number;
  category: string;
  message: string;
  pagePath?: string;
}): UserFeedbackRecord {
  const db = getDb();
  const id = `fb-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const rating = Math.min(5, Math.max(1, Math.round(params.rating || 5)));
  const category = params.category.trim() || "general";
  const message = params.message.trim().slice(0, 2000);
  const pagePath = (params.pagePath || "").trim().slice(0, 160);

  db.prepare(
    `INSERT INTO user_feedback (id, user_id, rating, category, message, page_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, params.userId, rating, category, message, pagePath, now);

  return {
    id,
    userId: params.userId,
    rating,
    category,
    message,
    pagePath,
    createdAt: now,
  };
}

export function dismissNotification(userId: string, notifKey: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO dismissed_notifications (user_id, notif_key, dismissed_at)
     VALUES (?, ?, ?)`
  ).run(userId, notifKey, now);
  db.prepare(
    `UPDATE in_app_notifications SET dismissed_at = ?, is_read = 1 WHERE user_id = ? AND (id = ? OR dedupe_key = ?)`
  ).run(now, userId, notifKey, notifKey);
}

export function listInAppNotifications(
  userId: string,
  referenceDateIso = getTodayIsoDate()
): InAppNotification[] {
  const prefs = getUserPreferences(userId);
  if (!prefs.inAppRemindersEnabled) return [];

  const db = getDb();
  const dismissedRows = db
    .prepare(`SELECT notif_key FROM dismissed_notifications WHERE user_id = ?`)
    .all(userId);
  const dismissed = new Set(dismissedRows.map((r) => String(r.notif_key)));

  const profile = getProfileByUserId(userId);
  const saved = listSavedOpportunities(userId);
  const apps = listApplications(userId);
  const docs = listUserDocuments(userId);
  const notifications: InAppNotification[] = [];
  const nowIso = new Date().toISOString();
  const nowRef = new Date(referenceDateIso + "T00:00:00Z").getTime();

  // 1. Persisted event-driven notifications (new matching verified opportunities & application updates)
  const persistedRows = db
    .prepare(
      `SELECT * FROM in_app_notifications
       WHERE user_id = ? AND dismissed_at IS NULL
       ORDER BY created_at DESC LIMIT 10`
    )
    .all(userId);
  for (const row of persistedRows) {
    const id = String(row.id);
    if (dismissed.has(id) || dismissed.has(String(row.dedupe_key))) continue;
    notifications.push({
      id,
      type: (row.type as InAppNotification["type"]) || "application_update",
      title: String(row.title),
      message: String(row.message),
      href: String(row.href),
      severity: (row.severity as InAppNotification["severity"]) || "info",
      createdAt: String(row.created_at),
    });
  }

  // 2. Active application closing deadlines & missing mandatory documents
  for (const app of apps) {
    if (
      app.status === "submitted" ||
      app.status === "accepted" ||
      app.status === "selected" ||
      app.status === "rejected" ||
      app.status === "withdrawn"
    ) {
      continue;
    }

    if (app.opportunity.deadlineType === "fixed") {
      const target = new Date(app.opportunity.deadline + "T00:00:00Z").getTime();
      const diffDays = Math.ceil((target - nowRef) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= prefs.deadlineReminderDays) {
        const id = `deadline-app-${app.id}`;
        if (!dismissed.has(id)) {
          notifications.push({
            id,
            type: "deadline_soon",
            title: `${app.opportunity.title} closes in ${diffDays} day${diffDays === 1 ? "" : "s"}`,
            message: `Deadline: ${app.opportunity.deadline}. Resume your application checklist to avoid last-day portal rush.`,
            href: `/opportunities/${app.opportunity.slug}/apply`,
            severity: diffDays <= 7 ? "warning" : "info",
            createdAt: app.updatedAt || nowIso,
          });
        }
      }
    }

    const docReqs = app.opportunity.documentRequirements ?? [];
    const uploadedKeys = new Set((app.documents ?? []).map((d) => d.docTypeKey));
    const missingMandatory = docReqs.filter(
      (req) => req.mandatory && !uploadedKeys.has(req.docTypeKey)
    );
    if (missingMandatory.length > 0) {
      const id = `missing-docs-${app.id}`;
      if (!dismissed.has(id)) {
        notifications.push({
          id,
          type: "missing_document",
          title: `${missingMandatory.length} mandatory doc(s) missing for ${app.opportunity.title}`,
          message: `Missing: ${missingMandatory.map((d) => d.label).join(", ")}. Attach from Vault or upload before deadline.`,
          href: `/opportunities/${app.opportunity.slug}/apply`,
          severity: "warning",
          createdAt: app.updatedAt || nowIso,
        });
      }
    }
  }

  // 3. Vault document expiry alerts (expired or expiring within 30 days)
  for (const doc of docs) {
    if (!doc.expiryDate || doc.applicationId) continue;
    const expired = isDocumentExpired(doc.expiryDate, referenceDateIso);
    const expMs = new Date(doc.expiryDate + "T00:00:00Z").getTime();
    const diffDays = Math.ceil((expMs - nowRef) / (1000 * 60 * 60 * 24));
    if (expired || (diffDays >= 0 && diffDays <= 30)) {
      const id = `doc-expiry-${doc.id}`;
      if (!dismissed.has(id)) {
        notifications.push({
          id,
          type: "expiring_document",
          title: expired
            ? `Expired document: ${doc.label}`
            : `Document expiring soon: ${doc.label}`,
          message: expired
            ? `"${doc.fileName}" expired on ${doc.expiryDate}. Upload a fresh copy before reusing.`
            : `"${doc.fileName}" expires on ${doc.expiryDate} (${diffDays} days left).`,
          href: "/profile",
          severity: "warning",
          createdAt: doc.createdAt || nowIso,
        });
      }
    }
  }

  // 4. Saved opportunities closing soon
  const appOppIds = new Set(apps.map((a) => a.opportunityId));
  for (const item of saved) {
    if (appOppIds.has(item.opportunityId)) continue;
    if (
      getOpportunityLifecycleStatus(item.opportunity, referenceDateIso) ===
      "closing_soon"
    ) {
      const id = `deadline-saved-${item.opportunityId}`;
      if (!dismissed.has(id)) {
        notifications.push({
          id,
          type: "deadline_soon",
          title: `Saved opportunity closing soon: ${item.opportunity.title}`,
          message: `Closes on ${item.opportunity.deadline}. Start your guided preparation before applications close.`,
          href: `/opportunities/${item.opportunity.slug}`,
          severity: "warning",
          createdAt: item.createdAt || nowIso,
        });
      }
    }
  }

  // 5. Profile completeness reminder
  if (
    !profile ||
    !profile.stateRegion ||
    profile.gpaRaw === null ||
    profile.annualFamilyIncomeInr === null
  ) {
    const id = "profile-missing-details";
    if (!dismissed.has(id)) {
      notifications.push({
        id,
        type: "missing_profile",
        title: "Unlock stricter scholarship & state scheme matches",
        message:
          "Adding your State, academic score, and optional annual family income removes 'More Details Needed' ambiguity.",
        href: "/profile",
        severity: "info",
        createdAt: nowIso,
      });
    }
  }

  return notifications.slice(0, 12);
}

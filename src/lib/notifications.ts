import crypto from "node:crypto";
import { getDb } from "./db.ts";
import { evaluateEligibility } from "./eligibility.ts";
import type {
  InAppNotification,
  NotificationDeliveryRecord,
  Opportunity,
  StudentProfile,
} from "../types/index.ts";

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Optionally sends a consent-gated email alert when RESEND_API_KEY is configured.
 * Records every delivery or skipped reason honestly in notification_deliveries.
 */
export async function sendConsentEmailIfConfigured(params: {
  userId: string;
  toEmail: string;
  notificationId: string;
  subject: string;
  bodyText: string;
}): Promise<NotificationDeliveryRecord> {
  const db = getDb();
  const id = `del-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.NAYORA_EMAIL_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    "NAYORA Alerts <onboarding@resend.dev>";

  if (!resendKey) {
    db.prepare(
      `INSERT INTO notification_deliveries (
        id, user_id, notification_id, channel, status, detail, created_at
      ) VALUES (?, ?, ?, 'email', 'skipped_no_provider', ?, ?)`
    ).run(
      id,
      params.userId,
      params.notificationId,
      "Email alert queued in-app only — configure RESEND_API_KEY to send live emails.",
      now
    );
    return {
      id,
      userId: params.userId,
      notificationId: params.notificationId,
      channel: "email",
      status: "skipped_no_provider",
      detail:
        "Email delivery skipped because RESEND_API_KEY is not configured.",
      createdAt: now,
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.toEmail],
        subject: params.subject,
        text: params.bodyText,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const status = res.ok ? "delivered" : "failed";
    const detail = res.ok
      ? `Delivered via Resend (${res.status}).`
      : `Resend API returned HTTP ${res.status}.`;

    db.prepare(
      `INSERT INTO notification_deliveries (
        id, user_id, notification_id, channel, status, detail, created_at
      ) VALUES (?, ?, ?, 'email', ?, ?, ?)`
    ).run(id, params.userId, params.notificationId, status, detail, now);

    return {
      id,
      userId: params.userId,
      notificationId: params.notificationId,
      channel: "email",
      status,
      detail,
      createdAt: now,
    };
  } catch (err) {
    const detail =
      err instanceof Error ? err.message.slice(0, 160) : "Email send failed";
    db.prepare(
      `INSERT INTO notification_deliveries (
        id, user_id, notification_id, channel, status, detail, created_at
      ) VALUES (?, ?, ?, 'email', 'failed', ?, ?)`
    ).run(id, params.userId, params.notificationId, detail, now);
    return {
      id,
      userId: params.userId,
      notificationId: params.notificationId,
      channel: "email",
      status: "failed",
      detail,
      createdAt: now,
    };
  }
}

export function createPersistedNotification(params: {
  userId: string;
  dedupeKey: string;
  type: InAppNotification["type"];
  title: string;
  message: string;
  href: string;
  severity?: InAppNotification["severity"];
}): InAppNotification | null {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id FROM in_app_notifications WHERE user_id = ? AND dedupe_key = ?`
    )
    .get(params.userId, params.dedupeKey);
  if (existing) return null;

  const id = `notif-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const severity = params.severity ?? "info";

  db.prepare(
    `INSERT INTO in_app_notifications (
      id, user_id, dedupe_key, type, title, message, href, severity, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    params.userId,
    params.dedupeKey,
    params.type,
    params.title,
    params.message,
    params.href,
    severity,
    now
  );

  db.prepare(
    `INSERT INTO notification_deliveries (
      id, user_id, notification_id, channel, status, detail, created_at
    ) VALUES (?, ?, ?, 'in_app', 'delivered', 'Stored in student notification inbox.', ?)`
  ).run(`del-${crypto.randomUUID()}`, params.userId, id, now);

  return {
    id,
    type: params.type,
    title: params.title,
    message: params.message,
    href: params.href,
    severity,
    createdAt: now,
  };
}

/**
 * Evaluates a newly verified & published opportunity against stored student profiles
 * and notifies every matching/eligible student who has in-app reminders enabled.
 */
export function notifyMatchingStudentsForOpportunity(
  opportunity: Opportunity
): number {
  const db = getDb();
  const userRows = db
    .prepare(
      `SELECT u.id AS user_id, u.email AS email,
              sp.full_name, sp.education_level, sp.institution, sp.field_of_study,
              sp.year_of_study, sp.graduation_year, sp.gpa_raw, sp.gpa_scale,
              sp.gpa_normalized_percent, sp.age, sp.annual_family_income_inr,
              sp.country, sp.state_region, sp.district, sp.city, sp.city_tier,
              sp.citizenship, sp.interests_json, sp.skills_json,
              sp.opportunity_preferences_json, sp.first_generation,
              sp.financial_need_eligible, sp.underrepresented_stem,
              sp.remote_only, sp.onboarding_completed, sp.updated_at,
              COALESCE(up.in_app_reminders_enabled, 1) AS in_app_enabled
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN user_preferences up ON up.user_id = u.id`
    )
    .all();

  let notifiedCount = 0;

  for (const row of userRows) {
    if (Number(row.in_app_enabled) === 0) continue;

    let profile: StudentProfile | null = null;
    if (row.full_name) {
      const parseArr = (raw: unknown): string[] => {
        try {
          const v = JSON.parse(String(raw ?? "[]"));
          return Array.isArray(v) ? v : [];
        } catch {
          return [];
        }
      };

      profile = {
        userId: String(row.user_id),
        fullName: String(row.full_name ?? ""),
        educationLevel: (row.education_level as StudentProfile["educationLevel"]) ?? "",
        institution: String(row.institution ?? ""),
        fieldOfStudy: String(row.field_of_study ?? ""),
        yearOfStudy: String(row.year_of_study ?? ""),
        graduationYear:
          row.graduation_year != null ? Number(row.graduation_year) : null,
        gpaRaw: row.gpa_raw != null ? Number(row.gpa_raw) : null,
        gpaScale: (row.gpa_scale as StudentProfile["gpaScale"]) ?? "10.0",
        gpaNormalizedPercent:
          row.gpa_normalized_percent != null
            ? Number(row.gpa_normalized_percent)
            : null,
        age: row.age != null ? Number(row.age) : null,
        annualFamilyIncomeInr:
          row.annual_family_income_inr != null
            ? Number(row.annual_family_income_inr)
            : null,
        country: String(row.country ?? "India"),
        stateRegion: String(row.state_region ?? ""),
        district: String(row.district ?? ""),
        city: String(row.city ?? ""),
        cityTier: (row.city_tier as StudentProfile["cityTier"]) ?? "",
        citizenship: String(row.citizenship ?? "India"),
        interests: parseArr(row.interests_json),
        skills: parseArr(row.skills_json),
        opportunityPreferences: parseArr(
          row.opportunity_preferences_json
        ) as StudentProfile["opportunityPreferences"],
        firstGeneration:
          row.first_generation != null
            ? Number(row.first_generation) === 1
            : null,
        financialNeedEligible:
          row.financial_need_eligible != null
            ? Number(row.financial_need_eligible) === 1
            : null,
        underrepresentedStem:
          row.underrepresented_stem != null
            ? Number(row.underrepresented_stem) === 1
            : null,
        remoteOnly: Number(row.remote_only) === 1,
        onboardingCompleted: Number(row.onboarding_completed) === 1,
        updatedAt: String(row.updated_at ?? ""),
      };
    }

    const evalResult = evaluateEligibility(profile, opportunity);
    const prefersCategory =
      !profile ||
      profile.opportunityPreferences.length === 0 ||
      profile.opportunityPreferences.includes(opportunity.category);

    // Notify students who are Eligible, OR match preferred category & need minimal info
    const shouldNotify =
      evalResult.status === "eligible" ||
      (evalResult.status === "needs_more_info" && prefersCategory);

    if (!shouldNotify) continue;

    const created = createPersistedNotification({
      userId: String(row.user_id),
      dedupeKey: `new-verified-${opportunity.id}`,
      type: "new_opportunity",
      title: `New verified ${opportunity.category.replace(/_/g, " ")}: ${opportunity.title}`,
      message: `${opportunity.organization} (${opportunity.stipendOrAmountLabel || "Verified Opportunity"}) matches your profile (${evalResult.status.replace(/_/g, " ")}). Deadline: ${opportunity.deadline}.`,
      href: `/opportunities/${opportunity.slug}`,
      severity: evalResult.status === "eligible" ? "success" : "info",
    });

    if (created) {
      notifiedCount++;
    }
  }

  return notifiedCount;
}

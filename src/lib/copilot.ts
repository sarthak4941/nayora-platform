import { ApiError, GoogleGenAI } from "@google/genai";
import type {
  EligibilityEvaluation,
  Opportunity,
  StudentProfile,
} from "../types/index.ts";
import { EDUCATION_LEVEL_LABELS } from "./eligibility.ts";
import { formatInr } from "./india-data.ts";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_FALLBACK_MODELS = [
  "gemini-3.1-flash-lite",
] as const;

export function getServerGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY ?? "").trim();
}
export const MAX_COPILOT_MESSAGE_LENGTH = 1200;
export const MAX_COPILOT_HISTORY_TURNS = 10;
export const COPILOT_RATE_LIMIT_MAX_REQUESTS = 20;
export const COPILOT_RATE_LIMIT_WINDOW_MS = 60_000;

const copilotRateLimitBuckets = new Map<string, number[]>();

/**
 * Enforces a sliding-window rate limit per caller key (user ID or client IP)
 * to protect live AI quota from accidental loops or abuse.
 */
export function consumeCopilotRateLimit(
  clientKey: string,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const cutoff = nowMs - COPILOT_RATE_LIMIT_WINDOW_MS;
  const existing = copilotRateLimitBuckets.get(clientKey) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= COPILOT_RATE_LIMIT_MAX_REQUESTS) {
    copilotRateLimitBuckets.set(clientKey, active);
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + COPILOT_RATE_LIMIT_WINDOW_MS - nowMs) / 1000)
    );
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  active.push(nowMs);
  copilotRateLimitBuckets.set(clientKey, active);

  // Periodically prune stale buckets if map grows
  if (copilotRateLimitBuckets.size > 500) {
    for (const [k, timestamps] of copilotRateLimitBuckets.entries()) {
      if (timestamps.every((ts) => ts <= cutoff)) {
        copilotRateLimitBuckets.delete(k);
      }
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, COPILOT_RATE_LIMIT_MAX_REQUESTS - active.length),
  };
}

export function clearCopilotRateLimitsForTests(): void {
  copilotRateLimitBuckets.clear();
}

export type CopilotActionType =
  | "explain_eligibility"
  | "preparation_plan"
  | "draft_response"
  | "explain_terminology"
  | "custom_question";

export interface CopilotTurnInput {
  role: "user" | "assistant";
  content: string;
}

export interface CopilotStudentSummary {
  savedCount: number;
  activeApplicationCount: number;
  eligibleCount: number;
  needsInfoCount: number;
  nearestDeadline?: { title: string; deadline: string } | null;
  preferredLanguage?: "en" | "hi";
  vaultDocumentsSummary?: string[];
  missingDocsAcrossApps?: Array<{ title: string; missingDocs: string[] }>;
  activeApplicationsSummary?: Array<{
    title: string;
    status: string;
    referenceId?: string | null;
    deadline: string;
  }>;
  verifiedSourcesSummary?: Array<{
    name: string;
    accessMode: string;
    lastSyncedAt: string | null;
  }>;
}

export interface CopilotCatalogItemSummary {
  slug: string;
  title: string;
  organization: string;
  category: string;
  benefit: string;
  deadline: string;
  deadlineType: string;
  verificationStatus: string;
  opportunityStatus?: string;
  officialUrl?: string;
  sourceName?: string;
  sourceUrl?: string;
  lastVerifiedAt?: string;
  eligibilityVerdict?: string;
}

export interface CopilotGroundingSource {
  title: string;
  url: string;
  sourceName: string;
  lastVerifiedAt: string;
}

export interface CopilotRunResult {
  reply: string;
  mode: "live_gemini" | "live_openai" | "demo_simulated";
  providerLabel: string;
  isSimulated: boolean;
  followUpPrompts?: string[];
  sources?: CopilotGroundingSource[];
  error?: string;
  httpStatus?: number;
}

export function getCopilotConfigurationStatus(): {
  configured: boolean;
  provider: "gemini" | "openai" | "demo";
  model?: string;
  label: string;
} {
  const geminiKey = getServerGeminiApiKey();
  if (geminiKey) {
    const configuredModel =
      process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    return {
      configured: true,
      provider: "gemini",
      model: configuredModel,
      label: `Gemini configured (${configuredModel}) — awaiting verified live response`,
    };
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      label: `OpenAI configured (${process.env.OPENAI_MODEL || "gpt-4o-mini"})`,
    };
  }
  return {
    configured: false,
    provider: "demo",
    label: "Live Gemini AI not configured on server — fallback guidance active",
  };
}

function buildSystemContext(
  profile: StudentProfile | null,
  opportunity: Opportunity | null,
  evaluation: EligibilityEvaluation | null,
  studentSummary?: CopilotStudentSummary,
  catalogSummary?: CopilotCatalogItemSummary[]
): string {
  const parts: string[] = [
    `You are NAYORA Opportunity Copilot — an intelligent, verified-first, India-first student guidance assistant inside NAYORA ("Every Potential Deserves an Opportunity").`,
    `NAYORA PLATFORM KNOWLEDGE (use accurate routes & facts only):
- Purpose: NAYORA solves PS06 (Opportunity Access for Every Student) by unifying scholarships, internships, fellowships, competitions, government schemes, mentorships, and skill development programs across India (School Class 10-12, ITI/Polytechnic/Diploma, UG, PG, Doctoral, Skill Programs, Recent Graduates).
- Discovering & Reporting Opportunities: Browse /opportunities (Discover), /opportunities?category=scholarship (Scholarships), /opportunities?category=internship (Internships), inspect full details at /opportunities/[slug], compare at /compare. Each listing clearly separates Verified Official Sources from Demonstration Records.
- Scheduled Ingestion & Admin Review (/admin): NAYORA monitors configured official sources and runs periodic lifecycle/source checks (Discover -> Verify Official URL -> Admin Review -> Publish -> Notify matching students). NAYORA does NOT claim to crawl the entire internet or bypass CAPTCHAs/login portals (such as NSP or AICTE authenticated sections); unverified discoveries cannot be published without review.
- Eligibility Engine: Deterministic rule-based engine at /eligibility ("My Eligibility") compares the student's /profile against explicit rules and gives Eligible, Needs More Info, or Not Eligible. NEVER alter or override these deterministic verdicts.
- Student Profile & Document Vault (/profile): Students upload and encrypt documents privately (Marksheets, Resume, Bonafide, Income, Caste/Category, Domicile, Certificates), review extracted draft details, and explicitly confirm before reusing. Aadhaar is NOT requested by default. Smart Document Matching classifies requirements into Available, Missing, Expired, and Needs Verification.
- Autofill Application Wizard & Tracker (/opportunities/[slug]/apply & /applications): Autofills confirmed student details, lets students explicitly choose & consent to attach Vault documents, requires review before submission, supports NAYORA-hosted reference IDs or official external portal handoff (never bypassing CAPTCHAs/logins or saving external passwords), and updates Application Tracker only upon confirmed submission.
- Navigation: / (Home), /dashboard (Dashboard), /opportunities (Discover), /eligibility (My Eligibility), /saved (Saved), /applications (Application Tracker), /copilot (AI Copilot), /profile (Profile & Vault), /preferences (Preferences), /admin (Admin & Source Management), /auth (Sign In).`,
    `STRICT GROUNDING & MULTILINGUAL GUIDELINES:
1. NEVER alter or override the deterministic eligibility verdict provided below.
2. NEVER invent schemes, official eligibility rules, benefits/stipends, deadlines, required documents, or external URLs. If information is missing, outdated, unverified, or not in context, state clearly: "I cannot verify that from NAYORA's approved records" and tell the student what needs verification.
3. NEVER claim an application is submitted unless the workspace record confirms status "submitted" and a verified submission date/reference.
4. For opportunity-specific answers, ALWAYS cite:
   - Opportunity Title and clickable NAYORA path [Title](/opportunities/slug)
   - Verification label (Verified Official Source vs Demonstration Record vs Needs Verification)
   - Official Source Name & Official URL (if present)
   - Last verified date and deadline/status
   - Separate clearly: **Verified / Opportunity Record Facts**, **Demo vs Uncertain Details**, **Student Profile & Vault Match**, and **Missing Info / Next Step**.
5. Language adaptation: Respond naturally in the same language as the student's message (English, Hindi, or Hinglish — e.g. if the student writes "Mere liye kaun si scholarships open hain?", answer warmly in clear Hinglish/Hindi while keeping opportunity titles, URLs, and official terms accurate).${
      studentSummary?.preferredLanguage === "hi"
        ? " Note: Student preference is set to Hindi/bilingual explanations where helpful."
        : ""
    }
6. Clarity & formatting: Get straight to the answer without unnecessary boilerplate greetings. Break long replies into clear \`###\` headings, crisp bullet lists, and clean Markdown tables where comparing programs or requirements. Keep wording simple, never mention underlying AI provider or model names, and keep Markdown links standalone (not wrapped inside \`**...**\`).`,
  ];

  if (profile) {
    parts.push(
      `AUTHORIZED STUDENT PROFILE:\nName: ${profile.fullName}\nPhone: ${
        profile.phone || "Not provided"
      }\nEducation: ${
        profile.educationLevel
          ? EDUCATION_LEVEL_LABELS[profile.educationLevel]
          : "Unspecified"
      }\nInstitution: ${profile.institution || "Unspecified"}\nCourse/Field: ${
        profile.fieldOfStudy || "Unspecified"
      }\nYear/Stage: ${profile.yearOfStudy || "Unspecified"}\nState/UT: ${
        profile.stateRegion || "Unspecified"
      }\nCity/District: ${
        [profile.city, profile.district].filter(Boolean).join(", ") ||
        "Unspecified"
      }\nScore: ${
        profile.gpaNormalizedPercent !== null
          ? `${profile.gpaNormalizedPercent}% (${profile.gpaRaw}/${profile.gpaScale})`
          : "Not provided"
      }\nAge: ${profile.age ?? "Not provided"}\nFamily Income: ${
        profile.annualFamilyIncomeInr !== null
          ? formatInr(profile.annualFamilyIncomeInr)
          : "Not disclosed"
      }\nSkills: [${profile.skills.join(", ")}]`
    );
  } else {
    parts.push(
      "STUDENT PROFILE: Visitor is not signed in or has not completed a profile. Do not fabricate personal credentials."
    );
  }

  if (studentSummary) {
    const extraLines: string[] = [
      `Eligible opportunities: ${studentSummary.eligibleCount}`,
      `Needs more info: ${studentSummary.needsInfoCount}`,
      `Saved count: ${studentSummary.savedCount}`,
      `Active tracked applications: ${studentSummary.activeApplicationCount}`,
    ];
    if (studentSummary.nearestDeadline) {
      extraLines.push(
        `Nearest deadline: ${studentSummary.nearestDeadline.title} (${studentSummary.nearestDeadline.deadline})`
      );
    }
    if (
      studentSummary.vaultDocumentsSummary &&
      studentSummary.vaultDocumentsSummary.length > 0
    ) {
      extraLines.push(
        `Student Document Vault items:\n${studentSummary.vaultDocumentsSummary
          .map((d) => `  - ${d}`)
          .join("\n")}`
      );
    } else {
      extraLines.push("Student Document Vault items: None uploaded yet.");
    }
    if (
      studentSummary.activeApplicationsSummary &&
      studentSummary.activeApplicationsSummary.length > 0
    ) {
      extraLines.push(
        `Student Applications:\n${studentSummary.activeApplicationsSummary
          .map(
            (a) =>
              `  - ${a.title} | status=${a.status}${
                a.referenceId ? ` | ref=${a.referenceId}` : ""
              } | deadline=${a.deadline}`
          )
          .join("\n")}`
      );
    }
    if (
      studentSummary.missingDocsAcrossApps &&
      studentSummary.missingDocsAcrossApps.length > 0
    ) {
      extraLines.push(
        `Missing/Pending Documents Detected:\n${studentSummary.missingDocsAcrossApps
          .map((m) => `  - ${m.title}: missing [${m.missingDocs.join(", ")}]`)
          .join("\n")}`
      );
    }
    if (
      studentSummary.verifiedSourcesSummary &&
      studentSummary.verifiedSourcesSummary.length > 0
    ) {
      extraLines.push(
        `Configured Official Sources:\n${studentSummary.verifiedSourcesSummary
          .map(
            (s) =>
              `  - ${s.name} (${s.accessMode}${
                s.lastSyncedAt ? `, last checked ${s.lastSyncedAt}` : ""
              })`
          )
          .join("\n")}`
      );
    }
    parts.push(`WORKSPACE & DOCUMENT READINESS SUMMARY:\n${extraLines.join("\n")}`);
  }

  if (catalogSummary && catalogSummary.length > 0 && !opportunity) {
    const catalogLines = catalogSummary
      .map(
        (item) =>
          `- [${item.title}](/opportunities/${item.slug}) | Category: ${item.category} | Status: ${
            item.opportunityStatus || "open"
          } | Verification: ${
            item.verificationStatus === "verified_source"
              ? "Verified Official Source"
              : item.verificationStatus === "demonstration_record"
                ? "Demonstration Record"
                : item.verificationStatus
          }${
            item.eligibilityVerdict
              ? ` | Your Verdict: ${item.eligibilityVerdict.toUpperCase()}`
              : ""
          } | Provider: ${item.organization} | Benefit: ${item.benefit} | Deadline: ${
            item.deadline
          } (${item.deadlineType}) | Source: ${
            item.sourceName || item.organization
          } (Verified ${item.lastVerifiedAt || "N/A"}) | Official Link: ${
            item.officialUrl || "On listing"
          }`
      )
      .join("\n");
    parts.push(
      `CURRENT NAYORA OPPORTUNITY CATALOG (${catalogSummary.length} listings — only cite records listed below):\n${catalogLines}`
    );
  }

  if (opportunity) {
    parts.push(
      `OPPORTUNITY RECORD (${
        opportunity.verificationStatus === "verified_source"
          ? "Verified Official Source"
          : opportunity.verificationStatus === "demonstration_record"
            ? "Demonstration Record"
            : opportunity.verificationStatus
      }):\nTitle: ${opportunity.title}\nOrganization: ${opportunity.organization}\nCategory: ${opportunity.category}\nPath on NAYORA: /opportunities/${opportunity.slug}\nOfficial Application URL: ${opportunity.officialUrl}\nSource URL: ${opportunity.sourceUrl || opportunity.officialUrl}\nLifecycle Status: ${opportunity.opportunityStatus || "open"}\nWho Can Apply: ${opportunity.whoCanApply}\nEducation Required: ${opportunity.educationRequirementText}\nAcademic Criteria: ${opportunity.academicCriteriaText}\nAge Criteria: ${opportunity.ageCriteriaText}\nIncome Criteria: ${opportunity.incomeCriteriaText}\nLocation: ${opportunity.locationRestrictionsText}\nBenefit: ${opportunity.stipendOrAmountLabel}\nWindow: ${opportunity.applicationStartDate} to ${opportunity.deadline}\nRequired Documents: ${opportunity.requiredDocuments.join("; ")}\nApplication Process: ${opportunity.applicationProcess.join(" -> ")}\nSource: ${opportunity.sourceName} (Last verified: ${opportunity.lastVerifiedAt})`
    );
  }

  if (evaluation) {
    const ruleLines = evaluation.rules
      .map(
        (r) =>
          `- [${r.severity.toUpperCase()}] ${r.label}: ${r.status.toUpperCase()} (${r.plainExplanation})`
      )
      .join("\n");
    parts.push(
      `DETERMINISTIC ELIGIBILITY VERDICT: ${evaluation.status.toUpperCase()} — ${evaluation.summaryHeadline}\nRULE BREAKDOWN:\n${ruleLines}`
    );
  }

  return parts.join("\n\n");
}

function buildFollowUpPrompts(
  opportunity: Opportunity | null,
  profile: StudentProfile | null
): string[] {
  if (opportunity) {
    return [
      `What documents should I upload for ${opportunity.title.split(" ")[0]}?`,
      "How do I avoid common rejection mistakes here?",
      "Help me personalize a 3-sentence introduction for my profile.",
    ];
  }
  return [
    profile
      ? "Which profile fields should I update to unlock more matches?"
      : "How do I check my eligibility?",
    "How can I find scholarships?",
    "What documents should I prepare?",
  ];
}

function generateDeterministicDemoReply(
  actionType: CopilotActionType,
  userMessage: string,
  profile: StudentProfile | null,
  opportunity: Opportunity | null,
  evaluation: EligibilityEvaluation | null,
  studentSummary?: CopilotStudentSummary
): string {
  const sourceTag =
    opportunity?.verificationStatus === "verified_source"
      ? "Verified Source"
      : "Demonstration Record";

  if (!opportunity) {
    const q = userMessage.toLowerCase();
    const profileLine = profile
      ? `${profile.fullName} · ${
          profile.educationLevel
            ? EDUCATION_LEVEL_LABELS[profile.educationLevel].split(" (")[0]
            : "Student"
        } · ${profile.fieldOfStudy || "Course unset"} · ${
          profile.stateRegion || profile.country
        }`
      : "Visitor / Not signed in";

    const missingGaps: string[] = [];
    if (!profile) {
      missingGaps.push("Sign in or complete your Student Profile");
    } else {
      if (profile.gpaRaw === null) missingGaps.push("Academic CGPA / Percentage");
      if (!profile.stateRegion) missingGaps.push("Indian State / UT domicile");
      if (profile.annualFamilyIncomeInr === null) {
        missingGaps.push("Annual Family Income (optional for income-capped schemes)");
      }
      if (!profile.cityTier) missingGaps.push("City / Town / Rural Tier");
      if (profile.skills.length === 0) missingGaps.push("Skills & technical tags");
    }

    let answerBody =
      "**General NAYORA Overview:** NAYORA (PathBridge) organizes Scholarships, Internships, Fellowships, Competitions, Government Schemes, Mentorship Programmes, and Skill Development into one clear workspace. Unlike keyword search alone, every match runs against transparent deterministic rules (`Eligible`, `Needs More Info`, or `Not Eligible`).";

    if (
      q.includes("improve") ||
      q.includes("profile") ||
      q.includes("unlock") ||
      q.includes("more match") ||
      q.includes("ready")
    ) {
      answerBody = `**Profile Optimization Guidance:**\n${
        missingGaps.length > 0
          ? `1. Fill these exact missing fields in **My Profile**: ${missingGaps.join(", ")}.\n2. Add 3–5 skills so Discover's skill filter highlights matching internships.\n3. Upload a generic Marksheet PDF and Resume into your **Document Vault** inside an active application so you can reuse them across Type A and Type B applications.`
          : `Your core profile fields look strong! Next steps: check any **Needs More Info** rules in **My Eligibility**, upload key documents early, and use **Compare** on up to 3 shortlisted items before applying.`
      }`;
    } else if (
      q.includes("first-year") ||
      q.includes("first year") ||
      q.includes("1st year") ||
      q.includes("diploma") ||
      q.includes("iti") ||
      q.includes("school") ||
      q.includes("beginner")
    ) {
      answerBody =
        "**Early-Stage, School, ITI & Diploma Strategy:** Open **Discover Opportunities** and filter by your **Education Level** (`School Class 10-12`, `ITI`, `Diploma / Polytechnic`, or `Undergraduate`) plus **Skill Development** or **Mentorship Programmes**. Look for rolling or fee-free cohorts (such as BhashaLearn or Open Scholar Lab) alongside state Polytechnic grants so you build real project evidence before 2nd/3rd-year internships.";
    } else if (
      q.includes("document") ||
      q.includes("vault") ||
      q.includes("aadhaar") ||
      q.includes("domicile") ||
      q.includes("income") ||
      q.includes("bonafide")
    ) {
      answerBody =
        "**Document Preparation & Privacy Guidance:** Keep clean PDF/JPG/PNG scans (<5 MB) of your **Latest Marksheet**, **College/ITI Bonafide Letter**, **1-Page Resume**, and (only for income-slab schemes) **Tehsildar Income Certificate**. NAYORA never asks for sensitive identity numbers unless explicitly required by a scheme rule, and requires your upload consent confirmation before storing documents privately.";
    } else if (
      q.includes("deadline") ||
      q.includes("summary") ||
      q.includes("next") ||
      q.includes("status") ||
      q.includes("workspace")
    ) {
      answerBody = studentSummary
        ? `**Your Workspace Snapshot:** You currently have **${studentSummary.eligibleCount} Eligible** matches, **${studentSummary.needsInfoCount} Needs More Info** matches, **${studentSummary.savedCount} Saved**, and **${studentSummary.activeApplicationCount} Tracked Applications**.${
            studentSummary.nearestDeadline
              ? ` Nearest deadline: **${studentSummary.nearestDeadline.title}** (**${studentSummary.nearestDeadline.deadline}**).`
              : ""
          }`
        : "**Workspace Next Steps:** Sign in to view your personalized Eligible counts, upcoming deadline reminders, saved shortlist, and step-by-step Apply checklists.";
    } else if (q.includes("apply") || q.includes("type a") || q.includes("type b")) {
      answerBody =
        "**How Applications Work in NAYORA:**\n- **Direct In-NAYORA Intake (Type A):** Complete all 5 steps (Profile Details -> Opportunity Questions -> Document Upload -> Review -> Submit) directly here and receive a NAYORA Reference ID (`NYR-2026-...`).\n- **External Official Portal (Type B):** NAYORA helps you verify eligibility, prepare answers, and organize documents first, then opens the external portal transparently without falsely claiming automatic portal submission.";
    }

    return [
      `### NAYORA Assistant Guidance`,
      `**Student Context:** ${profileLine}`,
      answerBody,
      missingGaps.length > 0
        ? `**Missing / Optional Info:** ${missingGaps.join(", ")}`
        : `**Profile Status:** Core eligibility details completed.`,
      ``,
      `*(Fallback guidance — live AI service unavailable right now.)*`,
    ].join("\n\n");
  }

  const profileSummary = profile
    ? `${profile.fullName} (${
        profile.educationLevel
          ? EDUCATION_LEVEL_LABELS[profile.educationLevel].split(" (")[0]
          : "Student"
      }, ${profile.fieldOfStudy || "Course unset"}, ${
        profile.stateRegion || profile.country
      })`
    : "No signed-in student profile (evaluating general record criteria only)";

  const missingInfo =
    evaluation && evaluation.missingProfileFields.length > 0
      ? evaluation.missingProfileFields.join(", ")
      : !profile
        ? "Sign in and complete your profile (education, state, marks) for personalized verification"
        : "No mandatory eligibility fields missing";

  if (actionType === "explain_eligibility" && evaluation) {
    const met = evaluation.rules.filter((r) => r.status === "met");
    const unmet = evaluation.rules.filter((r) => r.status === "unmet");
    const missing = evaluation.rules.filter((r) => r.status === "missing_info");

    const verdictLabel =
      evaluation.status === "eligible"
        ? "Eligible"
        : evaluation.status === "not_eligible"
          ? "Not Eligible"
          : "Needs More Information";

    return [
      `### Eligibility Explanation — ${opportunity.title}`,
      `**1. Opportunity Record (${sourceTag}):** ${opportunity.whoCanApply} · Deadline: ${opportunity.deadline}.`,
      `**2. Student-Provided Info:** ${profileSummary}.`,
      `**3. Deterministic Rule Outcome:** **${verdictLabel}** (${evaluation.requiredMetCount}/${evaluation.requiredTotalCount} core criteria satisfied).`,
      met.length > 0
        ? `**Criteria Met:**\n${met
            .map((r) => `- **${r.label}:** ${r.plainExplanation}`)
            .join("\n")}`
        : "",
      unmet.length > 0
        ? `**Criteria Not Met:**\n${unmet
            .map((r) => `- **${r.label}:** ${r.plainExplanation}`)
            .join("\n")}`
        : "",
      missing.length > 0
        ? `**4. Missing / Uncertain Info:**\n${missing
            .map((r) => `- **${r.label}:** ${r.plainExplanation}`)
            .join("\n")}`
        : `**4. Missing / Uncertain Info:** None — all mandatory fields are present.`,
      ``,
      `*(Simulated Fallback Mode — deterministic rules always govern eligibility.)*`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (actionType === "preparation_plan") {
    const steps = opportunity.requiredDocuments
      .map((doc, idx) => `${idx + 1}. **Document Ready Check:** ${doc}`)
      .join("\n");
    const proc = opportunity.applicationProcess
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join("\n");

    return [
      `### Preparation Checklist — ${opportunity.title}`,
      `**Record Info (${sourceTag}):** Window ${opportunity.applicationStartDate} → ${
        opportunity.deadlineType === "rolling"
          ? "Rolling Intake"
          : opportunity.deadline
      } · Support: ${opportunity.stipendOrAmountLabel}.`,
      `**Student Context:** ${profileSummary}.`,
      `**Required Documents Checklist:**\n${steps}`,
      `**Submission Steps:**\n${proc}`,
      `**Next Action:** Click "Start Application" on the opportunity page to save these items in your Application Tracker and check them off as you prepare.`,
      ``,
      `*(Simulated Fallback Mode — checklist built directly from opportunity requirements.)*`,
    ].join("\n\n");
  }

  if (actionType === "draft_response") {
    const field = profile?.fieldOfStudy || "my current field of study";
    const inst = profile?.institution || "my school/college";
    const loc = profile?.stateRegion || profile?.country || "India";
    const skills =
      profile?.skills && profile.skills.length > 0
        ? profile.skills.slice(0, 3).join(", ")
        : "problem-solving and coursework";

    return [
      `### Application Statement Starter Draft`,
      `**Note (AI-Generated Guidance):** Review and edit with your real examples before submitting. Never submit unedited placeholder claims.`,
      `> As a student of ${field} at ${inst} (${loc}), I am applying for **${opportunity.title}** offered by ${opportunity.organization}. Through my coursework and hands-on practice with ${skills}, I have focused on solving practical community and technical problems.`,
      `>`,
      `> This opportunity aligns directly with my next academic goals, and the support (${opportunity.stipendOrAmountLabel}) will help me dedicate focused time to building meaningful work.`,
      `**Missing / What to Personalize:**\n- Add one real project, trade skill, or community example from your own experience.\n- Confirm your ${opportunity.requiredDocuments[0] || "supporting documents"} match every figure mentioned.`,
      ``,
      `*(Simulated Fallback Mode — edit before using in any application.)*`,
    ].join("\n\n");
  }

  if (actionType === "explain_terminology") {
    const glossaryLines =
      opportunity.terminologyGlossary.length > 0
        ? opportunity.terminologyGlossary
            .map((g) => `- **${g.term}:** ${g.plainMeaning}`)
            .join("\n")
        : `- **Eligibility Rules:** Explicit academic, state, income, or age requirements defined by the organizer.\n- **Rolling Intake:** Applications are reviewed continuously rather than on one single cutoff day.`;

    return [
      `### Plain-Language Glossary — ${opportunity.title}`,
      glossaryLines,
      `**Record Details (${sourceTag}):** Income rule: ${opportunity.incomeCriteriaText} · Age rule: ${opportunity.ageCriteriaText}.`,
      ``,
      `*(Fallback guidance — live AI service unavailable right now.)*`,
    ].join("\n\n");
  }

  // Contextual custom question fallback using explicit query matching + India-first glossary
  const INDIA_COMMON_GLOSSARY = [
    {
      term: "Domicile Certificate",
      plainMeaning:
        "An official state-issued certificate proving you are a permanent resident of that Indian state (needed for state-level scholarships or domicile quotas).",
    },
    {
      term: "Bonafide Certificate",
      plainMeaning:
        "An official letter stamped by your school, ITI, polytechnic, or college confirming you are currently enrolled there.",
    },
    {
      term: "No Objection Certificate (NOC)",
      plainMeaning:
        "A signed permission letter from your college department allowing you to join an internship or training program.",
    },
    {
      term: "Income Certificate",
      plainMeaning:
        "An official annual household income document issued by a Tehsildar / Revenue Office / e-District portal to verify merit-cum-means or income limits.",
    },
    {
      term: "Merit-Cum-Means",
      plainMeaning:
        "A scholarship rule that checks both minimum academic marks (merit) and household income limits (means).",
    },
  ];

  const lowerQ = userMessage.toLowerCase();
  const combinedGlossary = [
    ...opportunity.terminologyGlossary,
    ...INDIA_COMMON_GLOSSARY.filter(
      (common) =>
        !opportunity.terminologyGlossary.some(
          (g) => g.term.toLowerCase() === common.term.toLowerCase()
        )
    ),
  ];

  const matchingGlossary = combinedGlossary.filter(
    (g) =>
      lowerQ.includes(g.term.toLowerCase()) ||
      g.term
        .toLowerCase()
        .split(/[\s()/-]+/)
        .some((w) => w.length > 3 && lowerQ.includes(w))
  );

  const focusedAnswer =
    lowerQ.includes("deadline") || lowerQ.includes("date")
      ? `Applications run from **${opportunity.applicationStartDate}** until **${
          opportunity.deadlineType === "rolling"
            ? "Rolling Intake (continuous review)"
            : opportunity.deadline
        }**. Aim to complete document verification at least 3–5 days early.`
      : lowerQ.includes("document") || lowerQ.includes("upload")
        ? `You will need: ${opportunity.requiredDocuments
            .map((d) => `**${d}**`)
            .join(", ")}.`
        : lowerQ.includes("stipend") ||
            lowerQ.includes("money") ||
            lowerQ.includes("benefit") ||
            lowerQ.includes("fee")
          ? `Financial support listed for this record is **${opportunity.stipendOrAmountLabel}** (${opportunity.benefits.join(
              "; "
            )}).`
          : lowerQ.includes("income") || lowerQ.includes("age")
            ? `**Age Criteria:** ${opportunity.ageCriteriaText}. **Income Criteria:** ${opportunity.incomeCriteriaText}.`
            : matchingGlossary.length > 0
              ? matchingGlossary
                  .map((g) => `**${g.term}:** ${g.plainMeaning}`)
                  .join("\n")
              : `${opportunity.whoCanApply} Core academic criteria: ${opportunity.academicCriteriaText}.`;

  return [
    `### Guided Answer`,
    `**Opportunity Record Info (${sourceTag}):** ${focusedAnswer}`,
    `**Student-Provided Info:** ${profileSummary}.`,
    `**Missing / Uncertain Info:** ${missingInfo}.`,
    `**Recommended Next Step:** Open **Application Tracker** to prepare the ${opportunity.requiredDocuments.length} required documents, or ask about deadlines, income limits, or specific terms.`,
    ``,
    `*(Fallback guidance — live AI service unavailable right now.)*`,
  ].join("\n\n");
}

function validateModelOutput(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (cleaned.length < 4) return null;
  return cleaned;
}

function classifyGeminiError(err: unknown): {
  kind: "invalid_key" | "rate_limit" | "timeout" | "transient" | "other";
  status?: number;
} {
  if (
    err instanceof Error &&
    (err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      /abort|timed?\s*out/i.test(err.message))
  ) {
    return { kind: "timeout", status: 504 };
  }

  const status = err instanceof ApiError ? err.status : undefined;
  const msg = err instanceof Error ? err.message : String(err ?? "");

  if (
    /api[_\s-]?key.*(not valid|invalid|expired)|invalid[_\s-]?api[_\s-]?key|permission_denied|unauthenticated/i.test(
      msg
    ) ||
    status === 401 ||
    status === 403
  ) {
    return { kind: "invalid_key", status: status ?? 401 };
  }

  if (status === 429 || /resource_exhausted|rate limit|quota/i.test(msg)) {
    return { kind: "rate_limit", status: 429 };
  }

  if (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 404 ||
    /high demand|unavailable|overloaded/i.test(msg)
  ) {
    return { kind: "transient", status };
  }

  return { kind: "other", status };
}

function buildGeminiContents(
  history: CopilotTurnInput[],
  effectivePrompt: string
) {
  return [
    ...history
      .filter((turn) => turn.content && turn.content.trim().length > 0)
      .slice(-10)
      .map((turn) => ({
        role: turn.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: turn.content.trim().slice(0, 1500) }],
      })),
    { role: "user" as const, parts: [{ text: effectivePrompt }] },
  ];
}

function buildGroundingSources(params: {
  text: string;
  opportunity: Opportunity | null;
  catalogSummary?: CopilotCatalogItemSummary[];
  groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
}): CopilotGroundingSource[] {
  const { text, opportunity, catalogSummary, groundingChunks } = params;
  const groundingSources: CopilotGroundingSource[] = [];
  const seenUrls = new Set<string>();

  if (opportunity) {
    seenUrls.add(opportunity.officialUrl);
    groundingSources.push({
      title: opportunity.title,
      url: opportunity.officialUrl,
      sourceName: opportunity.sourceName,
      lastVerifiedAt: opportunity.lastVerifiedAt,
    });
  } else if (catalogSummary && catalogSummary.length > 0) {
    for (const item of catalogSummary) {
      if (groundingSources.length >= 4) break;
      if (
        item.officialUrl &&
        !seenUrls.has(item.officialUrl) &&
        (text.toLowerCase().includes(item.title.toLowerCase().slice(0, 18)) ||
          item.eligibilityVerdict === "eligible")
      ) {
        seenUrls.add(item.officialUrl);
        groundingSources.push({
          title: item.title,
          url: `/opportunities/${item.slug}`,
          sourceName: item.sourceName || item.organization,
          lastVerifiedAt:
            item.lastVerifiedAt || new Date().toISOString().slice(0, 10),
        });
      }
    }
  }

  if (Array.isArray(groundingChunks)) {
    for (const chunk of groundingChunks) {
      const uri = chunk.web?.uri;
      if (uri && /^https?:\/\//i.test(uri) && !seenUrls.has(uri)) {
        seenUrls.add(uri);
        groundingSources.push({
          title: chunk.web?.title || uri,
          url: uri,
          sourceName: "Verified Web Source",
          lastVerifiedAt: new Date().toISOString().slice(0, 10),
        });
      }
    }
  }

  return groundingSources;
}

function buildUserFacingGeminiError(
  lastErrorClass: ReturnType<typeof classifyGeminiError> | null
): CopilotRunResult {
  if (lastErrorClass?.kind === "invalid_key") {
    return {
      reply: "",
      mode: "live_gemini",
      providerLabel: "NAYORA AI Copilot",
      isSimulated: false,
      httpStatus: 502,
      error: "NAYORA AI Copilot is temporarily unavailable. Please try again shortly.",
    };
  }
  if (lastErrorClass?.kind === "timeout") {
    return {
      reply: "",
      mode: "live_gemini",
      providerLabel: "NAYORA AI Copilot",
      isSimulated: false,
      httpStatus: 504,
      error: "NAYORA AI Copilot took a bit too long to respond. Please retry.",
    };
  }
  if (lastErrorClass?.kind === "rate_limit") {
    return {
      reply: "",
      mode: "live_gemini",
      providerLabel: "NAYORA AI Copilot",
      isSimulated: false,
      httpStatus: 429,
      error:
        "NAYORA AI Copilot is receiving high demand right now. Please wait a moment and try again.",
    };
  }
  return {
    reply: "",
    mode: "live_gemini",
    providerLabel: "NAYORA AI Copilot",
    isSimulated: false,
    httpStatus: 502,
    error: "NAYORA AI Copilot is temporarily unavailable right now. Please try again shortly.",
  };
}

const ACTION_INSTRUCTIONS: Record<CopilotActionType, string> = {
  explain_eligibility:
    "Explain why I received my deterministic eligibility status, which rules pass, and what is missing.",
  preparation_plan:
    "Give me a prioritized, step-by-step preparation checklist and timeline for this application.",
  draft_response:
    "Draft an authentic, grounded short personal statement tailored to my profile and this opportunity.",
  explain_terminology:
    "Explain any difficult application, document, or eligibility terms for this opportunity in plain language.",
  custom_question: "",
};

export async function runOpportunityCopilot(params: {
  actionType: CopilotActionType;
  message: string;
  history?: CopilotTurnInput[];
  profile: StudentProfile | null;
  opportunity: Opportunity | null;
  evaluation: EligibilityEvaluation | null;
  studentSummary?: CopilotStudentSummary;
  catalogSummary?: CopilotCatalogItemSummary[];
  allowDemoFallback?: boolean;
}): Promise<CopilotRunResult> {
  const {
    actionType,
    message,
    history = [],
    profile,
    opportunity,
    evaluation,
    studentSummary,
    catalogSummary,
    allowDemoFallback = false,
  } = params;
  const systemPrompt = buildSystemContext(
    profile,
    opportunity,
    evaluation,
    studentSummary,
    catalogSummary
  );
  const followUpPrompts = buildFollowUpPrompts(opportunity, profile);
  const effectivePrompt = message.trim() || ACTION_INSTRUCTIONS[actionType];

  const geminiKey = getServerGeminiApiKey();
  console.info(
    `[NAYORA Copilot] request_init hasGeminiKey=${Boolean(
      geminiKey
    )} env=${process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown"} action=${actionType}`
  );

  if (geminiKey) {
    const primaryModel =
      process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const candidateModels = Array.from(
      new Set<string>([primaryModel, ...GEMINI_FALLBACK_MODELS])
    );
    const contents = buildGeminiContents(history, effectivePrompt);
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    let lastErrorClass: ReturnType<typeof classifyGeminiError> | null = null;

    for (const model of candidateModels) {
      const enableWebSearch = process.env.NAYORA_ENABLE_GOOGLE_SEARCH === "1";
      const runAttempt = async (useSearchTool: boolean) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.35,
            maxOutputTokens: 1600,
            ...(useSearchTool ? { tools: [{ googleSearch: {} }] } : {}),
            abortSignal: AbortSignal.timeout(8500),
          },
        });

      try {
        let response;
        try {
          response = await runAttempt(enableWebSearch);
        } catch (firstErr) {
          if (enableWebSearch && classifyGeminiError(firstErr).kind === "rate_limit") {
            response = await runAttempt(false);
          } else {
            throw firstErr;
          }
        }

        const text = validateModelOutput(response.text);
        if (!text) {
          console.warn(
            `[NAYORA Copilot] gemini_empty_response model=${model}`
          );
          lastErrorClass = { kind: "other", status: 502 };
          continue;
        }

        console.info(`[NAYORA Copilot] gemini_success model=${model}`);

        const rawChunks = (
          response as {
            candidates?: Array<{
              groundingMetadata?: {
                groundingChunks?: Array<{
                  web?: { uri?: string; title?: string };
                }>;
              };
            }>;
          }
        ).candidates?.[0]?.groundingMetadata?.groundingChunks;

        const groundingSources = buildGroundingSources({
          text,
          opportunity,
          catalogSummary,
          groundingChunks: rawChunks,
        });

        return {
          reply: text,
          mode: "live_gemini",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          followUpPrompts,
          sources: groundingSources,
        };
      } catch (err) {
        const classified = classifyGeminiError(err);
        lastErrorClass = classified;
        console.error(
          `[NAYORA Copilot] gemini_error model=${model} kind=${classified.kind} status=${
            classified.status ?? "unknown"
          }`
        );
        if (classified.kind === "invalid_key") {
          return buildUserFacingGeminiError(classified);
        }
        if (
          classified.kind === "timeout" ||
          classified.kind === "transient" ||
          classified.kind === "rate_limit"
        ) {
          continue;
        }
        break;
      }
    }

    return buildUserFacingGeminiError(lastErrorClass);
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
    try {
      const messages = [
        { role: "system", content: systemPrompt },
        ...history
          .filter((turn) => turn.content && turn.content.trim().length > 0)
          .slice(-10)
          .map((turn) => ({
            role: turn.role,
            content: turn.content.trim().slice(0, 1500),
          })),
        { role: "user", content: effectivePrompt },
      ];

      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.35,
            max_tokens: 1200,
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!response.ok) {
        console.error(`[NAYORA Copilot] fallback_provider_error status=${response.status}`);
        return {
          reply: "",
          mode: "live_openai",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          httpStatus: response.status === 429 ? 429 : 502,
          error: "NAYORA AI Copilot is temporarily unavailable. Please retry shortly.",
        };
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = validateModelOutput(data.choices?.[0]?.message?.content);
      if (!text) {
        return {
          reply: "",
          mode: "live_openai",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          httpStatus: 502,
          error: "NAYORA AI Copilot did not return an answer. Please retry.",
        };
      }

      return {
        reply: text,
        mode: "live_openai",
        providerLabel: "NAYORA AI Copilot",
        isSimulated: false,
        followUpPrompts,
      };
    } catch (err) {
      return {
        reply: "",
        mode: "live_openai",
        providerLabel: "NAYORA AI Copilot",
        isSimulated: false,
        httpStatus: err instanceof Error && err.name === "TimeoutError" ? 504 : 502,
        error:
          err instanceof Error && err.name === "TimeoutError"
            ? "NAYORA AI Copilot took too long to respond. Please retry."
            : "NAYORA AI Copilot could not be reached. Please try again.",
      };
    }
  }

  if (!allowDemoFallback) {
    console.warn(
      `[NAYORA Copilot] unavailable: GEMINI_API_KEY missing and fallback disabled`
    );
    return {
      reply: "",
      mode: "demo_simulated",
      providerLabel: "NAYORA AI Copilot",
      isSimulated: false,
      httpStatus: 503,
      error:
        "NAYORA AI Copilot is currently unavailable right now. Please try again later.",
    };
  }

  return {
    reply: generateDeterministicDemoReply(
      actionType,
      effectivePrompt,
      profile,
      opportunity,
      evaluation,
      studentSummary
    ),
    mode: "demo_simulated",
    providerLabel: "NAYORA AI Copilot",
    isSimulated: true,
    followUpPrompts,
  };
}

/**
 * Streams genuine real-time token deltas from Gemini's `generateContentStream` API.
 * Falls back cleanly across candidate Flash-Lite models if an error occurs before the
 * first chunk arrives, and respects client-initiated aborts (`Stop Generating`).
 */
export async function streamOpportunityCopilot(params: {
  actionType: CopilotActionType;
  message: string;
  history?: CopilotTurnInput[];
  profile: StudentProfile | null;
  opportunity: Opportunity | null;
  evaluation: EligibilityEvaluation | null;
  studentSummary?: CopilotStudentSummary;
  catalogSummary?: CopilotCatalogItemSummary[];
  abortSignal?: AbortSignal;
  onChunk: (delta: string) => void | Promise<void>;
}): Promise<CopilotRunResult & { aborted?: boolean }> {
  const {
    actionType,
    message,
    history = [],
    profile,
    opportunity,
    evaluation,
    studentSummary,
    catalogSummary,
    abortSignal,
    onChunk,
  } = params;

  const systemPrompt = buildSystemContext(
    profile,
    opportunity,
    evaluation,
    studentSummary,
    catalogSummary
  );
  const followUpPrompts = buildFollowUpPrompts(opportunity, profile);
  const effectivePrompt = message.trim() || ACTION_INSTRUCTIONS[actionType];
  const geminiKey = getServerGeminiApiKey();

  console.info(
    `[NAYORA Copilot] stream_init hasGeminiKey=${Boolean(
      geminiKey
    )} env=${process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown"} action=${actionType}`
  );

  if (!geminiKey) {
    console.warn("[NAYORA Copilot] stream_unavailable: GEMINI_API_KEY missing");
    return {
      reply: "",
      mode: "demo_simulated",
      providerLabel: "NAYORA AI Copilot",
      isSimulated: false,
      httpStatus: 503,
      error:
        "NAYORA AI Copilot is temporarily unavailable right now. Please try again later.",
    };
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const candidateModels = Array.from(
    new Set<string>([primaryModel, ...GEMINI_FALLBACK_MODELS])
  );
  const contents = buildGeminiContents(history, effectivePrompt);
  const ai = new GoogleGenAI({ apiKey: geminiKey });

  let lastErrorClass: ReturnType<typeof classifyGeminiError> | null = null;

  for (const model of candidateModels) {
    if (abortSignal?.aborted) {
      return {
        reply: "",
        mode: "live_gemini",
        providerLabel: "NAYORA AI Copilot",
        isSimulated: false,
        aborted: true,
        followUpPrompts,
        sources: [],
      };
    }

    const enableWebSearch = process.env.NAYORA_ENABLE_GOOGLE_SEARCH === "1";
    const attemptController = new AbortController();
    let firstChunkReceived = false;
    let accumulated = "";
    const collectedChunks: Array<{ web?: { uri?: string; title?: string } }> = [];

    const onParentAbort = () => attemptController.abort();
    abortSignal?.addEventListener("abort", onParentAbort, { once: true });

    // Timeout guards stalled connection before first chunk; longer overall ceiling for streaming
    const firstChunkTimer = setTimeout(() => {
      if (!firstChunkReceived) {
        attemptController.abort();
      }
    }, 8500);
    const totalTimer = setTimeout(() => {
      attemptController.abort();
    }, 50000);

    try {
      const startStream = async (useSearchTool: boolean) =>
        ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.35,
            maxOutputTokens: 1600,
            ...(useSearchTool ? { tools: [{ googleSearch: {} }] } : {}),
            abortSignal: attemptController.signal,
          },
        });

      let stream;
      try {
        stream = await startStream(enableWebSearch);
      } catch (firstErr) {
        if (enableWebSearch && classifyGeminiError(firstErr).kind === "rate_limit") {
          stream = await startStream(false);
        } else {
          throw firstErr;
        }
      }

      for await (const chunk of stream) {
        if (abortSignal?.aborted) break;
        const delta = typeof chunk.text === "string" ? chunk.text : "";
        if (delta) {
          if (!firstChunkReceived) {
            firstChunkReceived = true;
            clearTimeout(firstChunkTimer);
          }
          accumulated += delta;
          await onChunk(delta);
        }
        const rawGrounding = (
          chunk as {
            candidates?: Array<{
              groundingMetadata?: {
                groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
              };
            }>;
          }
        ).candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(rawGrounding)) {
          collectedChunks.push(...rawGrounding);
        }
      }

      const finalText = accumulated.trim();
      if (abortSignal?.aborted) {
        const groundingSources = buildGroundingSources({
          text: finalText,
          opportunity,
          catalogSummary,
          groundingChunks: collectedChunks,
        });
        console.info(`[NAYORA Copilot] gemini_stream_stopped model=${model}`);
        return {
          reply: finalText,
          mode: "live_gemini",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          aborted: true,
          followUpPrompts,
          sources: groundingSources,
        };
      }

      if (!validateModelOutput(finalText)) {
        console.warn(`[NAYORA Copilot] gemini_stream_empty model=${model}`);
        lastErrorClass = { kind: "other", status: 502 };
        continue;
      }

      console.info(`[NAYORA Copilot] gemini_stream_success model=${model}`);
      const groundingSources = buildGroundingSources({
        text: finalText,
        opportunity,
        catalogSummary,
        groundingChunks: collectedChunks,
      });

      return {
        reply: finalText,
        mode: "live_gemini",
        providerLabel: "NAYORA AI Copilot",
        isSimulated: false,
        followUpPrompts,
        sources: groundingSources,
      };
    } catch (err) {
      if (abortSignal?.aborted) {
        return {
          reply: accumulated.trim(),
          mode: "live_gemini",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          aborted: true,
          followUpPrompts,
          sources: [],
        };
      }
      if (firstChunkReceived && accumulated.trim().length > 20) {
        console.warn(`[NAYORA Copilot] gemini_stream_interrupted model=${model}`);
        return {
          reply: accumulated.trim(),
          mode: "live_gemini",
          providerLabel: "NAYORA AI Copilot",
          isSimulated: false,
          httpStatus: 502,
          error: "Response stream was interrupted mid-generation. Please retry.",
        };
      }
      const classified = classifyGeminiError(err);
      lastErrorClass = classified;
      console.error(
        `[NAYORA Copilot] gemini_stream_error model=${model} kind=${classified.kind} status=${
          classified.status ?? "unknown"
        }`
      );
      if (classified.kind === "invalid_key") {
        return buildUserFacingGeminiError(classified);
      }
      if (
        classified.kind === "timeout" ||
        classified.kind === "transient" ||
        classified.kind === "rate_limit"
      ) {
        continue;
      }
      break;
    } finally {
      clearTimeout(firstChunkTimer);
      clearTimeout(totalTimer);
      abortSignal?.removeEventListener("abort", onParentAbort);
    }
  }

  return buildUserFacingGeminiError(lastErrorClass);
}

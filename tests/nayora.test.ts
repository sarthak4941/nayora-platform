import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const testDbPath = path.join(
  os.tmpdir(),
  `nayora-phase2-${Date.now()}-${Math.random().toString(36).slice(2)}.db`
);
process.env.NAYORA_DB_PATH = testDbPath;

import {
  evaluateEligibility,
  normalizeGpaToPercent,
} from "../src/lib/eligibility.ts";
import {
  getDb,
  getDbStorageInfo,
  hashPasswordSync,
  resetDbCacheForTests,
  resolveDbTarget,
  verifyPasswordSync,
} from "../src/lib/db.ts";
import {
  authenticateUser,
  confirmExternalSubmission,
  confirmUserDocumentDetails,
  createOrGetApplication,
  createUserAccount,
  createUserDocument,
  deleteApplicationForUser,
  deleteUserDocument,
  getAllOpportunities,
  getApplicationForUser,
  getDemoUserAccount,
  getOpportunityBySlugOrId,
  getProfileByUserId,
  getUploadStorageRoot,
  getUserDocumentWithPath,
  getUserPreferences,
  listApplications,
  listInAppNotifications,
  listRecentlyViewed,
  listSavedOpportunities,
  listSearchHistory,
  promoteUserRole,
  readDecryptedUserDocument,
  recordRecentlyViewed,
  recordSearchHistory,
  saveOpportunityForUser,
  submitApplicationWorkflow,
  toggleApplicationTask,
  updateApplicationForUser,
  upsertProfile,
  upsertUserPreferences,
} from "../src/lib/repository.ts";
import { getOpportunityLifecycleStatus } from "../src/lib/india-data.ts";
import {
  signDocumentAccessToken,
  signSessionToken,
  verifyDocumentAccessToken,
  verifySessionToken,
} from "../src/lib/session-token.ts";
import {
  clearCopilotRateLimitsForTests,
  consumeCopilotRateLimit,
  DEFAULT_GEMINI_MODEL,
  getCopilotConfigurationStatus,
  getServerGeminiApiKey,
  runOpportunityCopilot,
} from "../src/lib/copilot.ts";
import { extractDocumentFields, extractTextFromPdfBuffer } from "../src/lib/document-extractor.ts";
import { matchDocumentsForOpportunity } from "../src/lib/document-matcher.ts";
import {
  approveAndPublishCandidate,
  ingestCandidateRecord,
  isStudentOpportunityRelevantText,
  listOpportunityReports,
  listOpportunitySources,
  parseRssOrAtomFeed,
  resolveOpportunityReport,
  submitOpportunityReport,
  verifyPublishedOpportunityUrls,
} from "../src/lib/ingestion.ts";
import {
  normalizeTursoHttpEndpoint,
  pullCatalogFromTursoToLocalSqlite,
  pushCatalogAndLogsToTurso,
} from "../src/lib/turso.ts";
import { decryptPrivateBuffer, encryptPrivateBuffer } from "../src/lib/storage.ts";
import {
  clearOtpRateLimitsForTests,
  getAllowedResendTestEmail,
  getConfiguredEmailSender,
  getOtpProviderStatus,
  requestEmailOtp,
  requestSmsOtp,
  validateEmailAddress,
  validateMobileNumber,
  verifyOtpChallenge,
} from "../src/lib/otp-auth.ts";
import { streamOpportunityCopilot } from "../src/lib/copilot.ts";
import {
  DEMO_ACCOUNT_CREDENTIALS,
  SEED_OPPORTUNITIES,
} from "../src/lib/seed-data.ts";

describe("NAYORA Phase 2 — India-First Eligibility, Auth & Security Suite", () => {
  before(() => {
    getDb();
  });

  after(() => {
    resetDbCacheForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const target = `${testDbPath}${suffix}`;
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  });

  it("normalizes 4.0 GPA, 10.0 CGPA, and 100% scales accurately", () => {
    assert.equal(normalizeGpaToPercent(3.2, "4.0"), 80);
    assert.equal(normalizeGpaToPercent(8.4, "10.0"), 84);
    assert.equal(normalizeGpaToPercent(77.5, "100"), 77.5);
    assert.equal(normalizeGpaToPercent(null, "10.0"), null);
  });

  it("evaluates Indian state domicile, diploma/polytechnic, ITI, INR income, and age rules", () => {
    const pragati = getOpportunityBySlugOrId(
      "opp-pragati-state-polytechnic-grant"
    );
    const kushalIti = getOpportunityBySlugOrId("opp-kushal-iti-apprenticeship");
    const vidyaSchool = getOpportunityBySlugOrId("opp-vidyasetu-school-grant");
    assert.ok(pragati && kushalIti && vidyaSchool);

    // Polytechnic student in Maharashtra with ₹3.2L family income -> Eligible for Pragati & Kushal ITI
    const polyUser = createUserAccount(
      "priya.poly@nayora.test",
      "StrongPass!2026",
      "Priya Patil"
    );
    const polyProfile = upsertProfile(polyUser.id, {
      fullName: "Priya Patil",
      educationLevel: "diploma_polytechnic",
      institution: "Government Polytechnic Nashik",
      fieldOfStudy: "Mechanical Engineering Diploma",
      yearOfStudy: "2nd Year",
      graduationYear: 2027,
      gpaRaw: 76,
      gpaScale: "100",
      age: 19,
      annualFamilyIncomeInr: 320000,
      country: "India",
      stateRegion: "Maharashtra",
      district: "Nashik",
      city: "Nashik",
      cityTier: "tier_2",
      citizenship: "India",
      interests: ["Renewable Energy"],
      skills: ["CAD / Workshop Tools"],
      opportunityPreferences: ["scholarship", "internship"],
      firstGeneration: true,
      financialNeedEligible: true,
      underrepresentedStem: true,
      remoteOnly: false,
    });

    const resPragati = evaluateEligibility(polyProfile, pragati);
    assert.equal(resPragati.status, "eligible");

    const resIti = evaluateEligibility(polyProfile, kushalIti);
    assert.equal(resIti.status, "eligible");

    const resSchool = evaluateEligibility(polyProfile, vidyaSchool);
    assert.equal(resSchool.status, "not_eligible");

    // Same Polytechnic student missing income -> Needs More Info for Pragati
    const noIncomeProfile = { ...polyProfile, annualFamilyIncomeInr: null };
    const resMissingInc = evaluateEligibility(noIncomeProfile, pragati);
    assert.equal(resMissingInc.status, "needs_more_info");
    assert.ok(
      resMissingInc.missingProfileFields.includes("Annual Family Income (INR)")
    );

    // Student from Rajasthan (outside Maharashtra/Karnataka) -> Not Eligible for Pragati
    const rajProfile = { ...polyProfile, stateRegion: "Rajasthan" };
    const resWrongState = evaluateEligibility(rajProfile, pragati);
    assert.equal(resWrongState.status, "not_eligible");
  });

  it("enforces password hashing, signed tokens, and strict cross-user isolation", () => {
    const hash = hashPasswordSync("IndiaStudent!99");
    assert.equal(verifyPasswordSync("IndiaStudent!99", hash), true);
    assert.equal(verifyPasswordSync("WrongPass", hash), false);

    const token = signSessionToken("user-abc");
    assert.equal(verifySessionToken(token), "user-abc");
    assert.equal(verifySessionToken(token + "x"), null);

    const userA = createUserAccount(
      "usera.p2@nayora.test",
      "PasswordA!123",
      "Student A"
    );
    const userB = createUserAccount(
      "userb.p2@nayora.test",
      "PasswordB!123",
      "Student B"
    );
    assert.ok(authenticateUser("usera.p2@nayora.test", "PasswordA!123"));
    assert.equal(authenticateUser("usera.p2@nayora.test", "wrong"), null);

    saveOpportunityForUser(
      userA.id,
      "opp-meritbridge-stem-2027",
      "Private note A"
    );
    assert.equal(listSavedOpportunities(userA.id).length, 1);
    assert.equal(listSavedOpportunities(userB.id).length, 0);

    const appA = createOrGetApplication(
      userA.id,
      "opp-civicpulse-internship-2027",
      "high"
    );
    assert.ok(appA.tasks.length >= 3);
    assert.equal(listApplications(userB.id).length, 0);
    assert.equal(getApplicationForUser(userB.id, appA.id), null);
    assert.equal(
      updateApplicationForUser(userB.id, appA.id, { status: "submitted" }),
      null
    );
    assert.equal(deleteApplicationForUser(userB.id, appA.id), false);

    const toggled = toggleApplicationTask(userA.id, appA.tasks[0].id, true);
    assert.equal(toggled?.isCompleted, true);
    const submitted = updateApplicationForUser(userA.id, appA.id, {
      status: "submitted",
      outcomeNotes: "Submitted early",
    });
    assert.equal(submitted?.status, "submitted");
    assert.ok(submitted?.submittedAt);
  });

  it("distinguishes verified/record info, student profile, and missing info in Copilot fallback", async () => {
    const savedGemini = process.env.GEMINI_API_KEY;
    const savedGoogle = process.env.GOOGLE_API_KEY;
    const savedOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const opps = getAllOpportunities();
      assert.equal(opps.length, SEED_OPPORTUNITIES.length);
      assert.ok(opps.length >= 14);
      const target = opps[0];
      const evalResult = evaluateEligibility(null, target);

      const res = await runOpportunityCopilot({
        actionType: "explain_eligibility",
        message: "",
        profile: null,
        opportunity: target,
        evaluation: evalResult,
        allowDemoFallback: true,
      });

      assert.equal(res.isSimulated, true);
      assert.equal(res.mode, "demo_simulated");
      assert.match(res.reply, /Fallback/i);
      assert.match(res.reply, /Student-Provided Info/i);

      const termRes = await runOpportunityCopilot({
        actionType: "custom_question",
        message: "What does Domicile Certificate mean?",
        profile: null,
        opportunity: target,
        evaluation: evalResult,
        allowDemoFallback: true,
      });
      assert.match(termRes.reply, /Domicile Certificate/i);
      assert.match(termRes.reply, /resident of that Indian state/i);
    } finally {
      if (savedGemini) process.env.GEMINI_API_KEY = savedGemini;
      if (savedGoogle) process.env.GOOGLE_API_KEY = savedGoogle;
      if (savedOpenAi) process.env.OPENAI_API_KEY = savedOpenAi;
    }
  });

  it("supports 7 categories including government_scheme, preferences persistence, and expired lifecycle", () => {
    const opps = getAllOpportunities();
    const categories = new Set(opps.map((o) => o.category));
    assert.ok(categories.has("government_scheme"));
    assert.ok(categories.has("mentorship"));
    assert.ok(categories.has("scholarship"));
    assert.ok(categories.has("internship"));
    assert.ok(categories.has("fellowship"));
    assert.ok(categories.has("competition"));
    assert.ok(categories.has("skill_development"));

    for (const o of opps) {
      assert.ok((o.skillsRequired?.length ?? 0) >= 2);
      assert.ok(
        o.applicationType === "internal_nayora" ||
          o.applicationType === "external_portal"
      );
      assert.ok((o.documentRequirements?.length ?? 0) >= 1);
    }

    assert.equal(
      getOpportunityLifecycleStatus(
        { deadline: "2026-10-01", deadlineType: "fixed" },
        "2026-11-29"
      ),
      "expired"
    );

    const prefUser = createUserAccount(
      "pref.theme@nayora.test",
      "ThemePass!2026",
      "Theme Tester"
    );
    const saved = upsertUserPreferences(prefUser.id, {
      theme: "cream",
      language: "hi",
      deadlineReminderDays: 14,
    });
    assert.equal(saved.theme, "cream");
    assert.equal(saved.language, "hi");
    assert.equal(saved.deadlineReminderDays, 14);

    const loaded = getUserPreferences(prefUser.id);
    assert.equal(loaded.theme, "cream");
  });

  it("enforces secure private document storage & Type A internal vs Type B external workflows", async () => {
    const owner = createUserAccount(
      "vault.owner@nayora.test",
      "VaultPass!2026",
      "Vault Owner"
    );
    const otherUser = createUserAccount(
      "vault.other@nayora.test",
      "OtherPass!2026",
      "Other User"
    );

    const internalApp = createOrGetApplication(
      owner.id,
      "opp-civicpulse-internship-2027",
      "high"
    );
    const externalApp = createOrGetApplication(
      owner.id,
      "opp-meritbridge-stem-2027",
      "medium"
    );

    const doc = createUserDocument({
      userId: owner.id,
      applicationId: internalApp.id,
      opportunityId: internalApp.opportunityId,
      docTypeKey: "academic_transcript",
      label: "Marksheet PDF",
      fileName: "sem5-marksheet.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%test\n"),
      consentGiven: true,
    });

    assert.ok(getUserDocumentWithPath(owner.id, doc.id));
    assert.equal(getUserDocumentWithPath(otherUser.id, doc.id), null);
    assert.equal(deleteUserDocument(otherUser.id, doc.id), false);

    const snap = {
      fullName: "Vault Owner",
      email: "vault.owner@nayora.test",
      phone: "+91 9876543210",
      educationLevel: "undergraduate" as const,
      institution: "GCOEP Pune",
      fieldOfStudy: "Computer Science",
      yearOfStudy: "3rd Year",
      city: "Pune",
      stateRegion: "Maharashtra",
    };

    const internalSubmit = submitApplicationWorkflow(owner.id, internalApp.id, {
      mode: "internal_nayora",
      applicantSnapshot: snap,
      answers: { q_civic_challenge: "Bus schedule SMS tool" },
      consentConfirmed: true,
    });
    assert.ok(internalSubmit);
    assert.equal(internalSubmit.application.status, "submitted");
    assert.match(internalSubmit.referenceId || "", /^NYR-2026-/);
    assert.ok((internalSubmit.application.timeline?.length ?? 0) >= 1);

    const externalHandoff = submitApplicationWorkflow(owner.id, externalApp.id, {
      mode: "external_portal",
      applicantSnapshot: snap,
      answers: { q_stem_goal: "Affordable clean water sensors" },
      consentConfirmed: true,
    });
    assert.ok(externalHandoff);
    assert.equal(externalHandoff.referenceId, null);
    assert.equal(externalHandoff.application.submittedType, "external_portal");
    assert.equal(externalHandoff.application.status, "ready_to_apply");

    recordRecentlyViewed(owner.id, "opp-janashiksha-state-stipend-demo");
    assert.equal(listRecentlyViewed(owner.id).length, 1);
    recordSearchHistory(owner.id, "polytechnic stipend", "government_scheme");
    assert.equal(listSearchHistory(owner.id).length, 1);

    // General Q&A in Copilot fallback without an opportunity selected
    const savedGemini = process.env.GEMINI_API_KEY;
    const savedGoogle = process.env.GOOGLE_API_KEY;
    const savedOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      const genReply = await runOpportunityCopilot({
        actionType: "custom_question",
        message: "What is NAYORA and how do I improve my profile?",
        profile: null,
        opportunity: null,
        evaluation: null,
        allowDemoFallback: true,
      });
      assert.match(genReply.reply, /NAYORA/i);
      assert.ok((genReply.followUpPrompts?.length ?? 0) >= 2);
    } finally {
      if (savedGemini) process.env.GEMINI_API_KEY = savedGemini;
      if (savedGoogle) process.env.GOOGLE_API_KEY = savedGoogle;
      if (savedOpenAi) process.env.OPENAI_API_KEY = savedOpenAi;
      deleteUserDocument(owner.id, doc.id);
    }
  });

  it("resolves writable serverless tmp storage instead of failing on /var/task/data when VERCEL=1", () => {
    const savedVercel = process.env.VERCEL;
    const savedDbPath = process.env.NAYORA_DB_PATH;
    const savedUploadDir = process.env.NAYORA_UPLOAD_DIR;
    const simDir = path.join(
      os.tmpdir(),
      `nayora-serverless-sim-${Date.now()}`
    );

    try {
      resetDbCacheForTests();
      process.env.VERCEL = "1";
      delete process.env.NAYORA_DB_PATH;
      delete process.env.NAYORA_UPLOAD_DIR;

      const unsetTarget = resolveDbTarget();
      assert.equal(unsetTarget.mode, "ephemeral_serverless_tmp");
      assert.equal(unsetTarget.isServerless, true);
      assert.ok(unsetTarget.dbPath.startsWith(path.resolve(os.tmpdir())));
      assert.equal(unsetTarget.dbPath.includes("/var/task/data"), false);

      process.env.NAYORA_DB_PATH = "./data/nayora.db";
      const relativeTarget = resolveDbTarget();
      assert.equal(relativeTarget.mode, "ephemeral_serverless_tmp");
      assert.ok(relativeTarget.dbPath.startsWith(path.resolve(os.tmpdir())));
      assert.equal(relativeTarget.dbPath.includes("/var/task/data"), false);

      process.env.NAYORA_DB_PATH = "/var/task/data/nayora.db";
      const readOnlyTarget = resolveDbTarget();
      assert.equal(readOnlyTarget.mode, "ephemeral_serverless_tmp");
      assert.ok(readOnlyTarget.dbPath.startsWith(path.resolve(os.tmpdir())));

      const uploadRoot = getUploadStorageRoot();
      assert.ok(uploadRoot.startsWith(path.resolve(os.tmpdir())));
      assert.equal(uploadRoot.includes("/var/task/data"), false);

      // Verify full DB schema + opportunity seed works in simulated Vercel tmp dir
      process.env.NAYORA_DB_PATH = path.join(simDir, "nayora.db");
      resetDbCacheForTests();
      const storageInfo = getDbStorageInfo();
      assert.equal(storageInfo.mode, "ephemeral_serverless_tmp");
      assert.equal(storageInfo.persistentAcrossDeploys, false);
      assert.equal(getAllOpportunities().length, SEED_OPPORTUNITIES.length);
    } finally {
      resetDbCacheForTests();
      if (savedVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = savedVercel;
      if (savedDbPath === undefined) delete process.env.NAYORA_DB_PATH;
      else process.env.NAYORA_DB_PATH = savedDbPath;
      if (savedUploadDir === undefined) delete process.env.NAYORA_UPLOAD_DIR;
      else process.env.NAYORA_UPLOAD_DIR = savedUploadDir;
      fs.rmSync(simDir, { recursive: true, force: true });
    }
  });

  it("seeds and migrates the demo student profile to Sarthak Patel while preserving login credentials and other users", () => {
    const db = getDb();
    const demoAccount = getDemoUserAccount();
    assert.equal(demoAccount.displayName, "Sarthak Patel (Demo Student)");
    assert.equal(demoAccount.email, DEMO_ACCOUNT_CREDENTIALS.email);

    const demoProfile = getProfileByUserId(demoAccount.id);
    assert.equal(demoProfile?.fullName, "Sarthak Patel");

    const authCheck = authenticateUser(
      DEMO_ACCOUNT_CREDENTIALS.email,
      DEMO_ACCOUNT_CREDENTIALS.password
    );
    assert.ok(authCheck);
    assert.equal(authCheck.displayName, "Sarthak Patel (Demo Student)");

    // Create an unrelated user and verify legacy demo migration only updates the demo student
    const otherUser = createUserAccount(
      `other-${Date.now()}@example.com`,
      "StrongPass123!",
      "Priya Nair"
    );
    db.prepare(`UPDATE users SET display_name = ? WHERE id = ?`).run(
      "Aarav Sharma (Demo Student)",
      demoAccount.id
    );
    db.prepare(`UPDATE student_profiles SET full_name = ? WHERE user_id = ?`).run(
      "Aarav Sharma",
      demoAccount.id
    );

    resetDbCacheForTests();
    getDb();

    const migratedDemo = getDemoUserAccount();
    assert.equal(migratedDemo.displayName, "Sarthak Patel (Demo Student)");
    assert.equal(getProfileByUserId(migratedDemo.id)?.fullName, "Sarthak Patel");

    const unchangedOther = authenticateUser(otherUser.email, "StrongPass123!");
    assert.equal(unchangedOther?.displayName, "Priya Nair");
  });

  it("reads strictly process.env.GEMINI_API_KEY on server, uses fast Flash-Lite model, enforces strict error mode & rate limiting", async () => {
    assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");

    const savedGemini = process.env.GEMINI_API_KEY;
    const savedGoogle = process.env.GOOGLE_API_KEY;
    const savedOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.GOOGLE_API_KEY = "AIzaSy-should-not-be-used-as-gemini-key";
    clearCopilotRateLimitsForTests();

    try {
      assert.equal(getServerGeminiApiKey(), "");
      const status = getCopilotConfigurationStatus();
      assert.equal(status.configured, false);
      assert.equal(status.provider, "demo");

      const strictRes = await runOpportunityCopilot({
        actionType: "custom_question",
        message: "Mere liye kaun si scholarships open hain?",
        profile: null,
        opportunity: null,
        evaluation: null,
        allowDemoFallback: false,
      });
      assert.equal(strictRes.reply, "");
      assert.equal(strictRes.httpStatus, 503);
      assert.equal(strictRes.isSimulated, false);
      assert.doesNotMatch(strictRes.error || "", /AIzaSy/i);
      assert.match(strictRes.error || "", /unavailable|offline|gemini|not configured/i);

      for (let i = 0; i < 20; i++) {
        const hit = consumeCopilotRateLimit("rate-test-user", 1000 + i);
        assert.equal(hit.allowed, true);
      }
      const blocked = consumeCopilotRateLimit("rate-test-user", 1050);
      assert.equal(blocked.allowed, false);
      assert.ok(blocked.retryAfterSeconds >= 1);
    } finally {
      clearCopilotRateLimitsForTests();
      if (savedGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = savedGemini;
      if (savedGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = savedGoogle;
      if (savedOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = savedOpenAi;
    }
  });

  it("encrypts private documents with AES-256-GCM, verifies signed URLs, extracts fields, confirms & syncs profile", async () => {
    const plain = Buffer.from(
      "%PDF-1.4\n(Name: Priya Nair) Tj\n(Institution: COEP Technological University) Tj\n(CGPA: 8.95) Tj\n(Income: Rs 240000) Tj\n(Certificate No: CERT-MH-2026-991) Tj\n%%EOF"
    );
    const enc = encryptPrivateBuffer(plain);
    assert.notEqual(enc.ciphertext.toString("utf8"), plain.toString("utf8"));
    const dec = decryptPrivateBuffer(enc.ciphertext, enc.ivHex, enc.tagHex);
    assert.equal(dec.toString("utf8"), plain.toString("utf8"));

    const extracted = extractTextFromPdfBuffer(plain);
    assert.match(extracted, /Priya Nair/);

    const fields = await extractDocumentFields({
      buffer: plain,
      mimeType: "application/pdf",
      fileName: "transcript.pdf",
      docTypeKey: "academic_transcript",
    });
    assert.equal(fields.extractionMethod, "pdf_text");
    assert.equal(fields.annualIncomeInr, 240000);

    const student = createUserAccount(
      `enc-${Date.now()}@nayora.test`,
      "StrongPass!2026",
      "Temp Name"
    );
    upsertProfile(student.id, {
      fullName: "Temp Name",
      phone: "+91 9822001122",
      educationLevel: "undergraduate",
      institution: "Old College",
      fieldOfStudy: "Computer Engineering",
      yearOfStudy: "3rd Year",
      graduationYear: 2027,
      gpaRaw: 8.5,
      gpaScale: "10.0",
      age: 20,
      annualFamilyIncomeInr: 400000,
      country: "India",
      stateRegion: "Maharashtra",
      district: "Pune",
      city: "Pune",
      cityTier: "tier_1",
      citizenship: "India",
      interests: ["AI"],
      skills: ["Python"],
      opportunityPreferences: ["scholarship"],
      firstGeneration: null,
      financialNeedEligible: true,
      underrepresentedStem: null,
      remoteOnly: false,
    });

    const doc = createUserDocument({
      userId: student.id,
      applicationId: null,
      opportunityId: null,
      docTypeKey: "academic_transcript",
      label: "B.Tech Sem 5 Marksheet",
      fileName: "transcript.pdf",
      mimeType: "application/pdf",
      buffer: plain,
      consentGiven: true,
      extractedFields: fields,
      expiryDate: "2028-12-31",
      providerScope: "general",
      verificationStatus: "pending_confirmation",
    });

    assert.equal(doc.verificationStatus, "pending_confirmation");
    assert.ok(doc.signedUrl);
    const urlObj = new URL(doc.signedUrl!, "http://localhost");
    assert.equal(
      verifyDocumentAccessToken(
        doc.id,
        student.id,
        urlObj.searchParams.get("token"),
        urlObj.searchParams.get("exp")
      ),
      true
    );
    assert.equal(
      verifyDocumentAccessToken(
        doc.id,
        "wrong-user",
        urlObj.searchParams.get("token"),
        urlObj.searchParams.get("exp")
      ),
      false
    );
    const validSig = signDocumentAccessToken(doc.id, student.id, 300);
    assert.equal(
      verifyDocumentAccessToken(
        doc.id,
        student.id,
        validSig.token,
        String(Math.floor(Date.now() / 1000) - 60)
      ),
      false
    );

    const decryptedRead = await readDecryptedUserDocument(student.id, doc.id);
    assert.ok(decryptedRead);
    assert.equal(decryptedRead.bytes.toString("utf8"), plain.toString("utf8"));

    const opp = getAllOpportunities()[0];
    const beforeConfirm = matchDocumentsForOpportunity(opp, [doc], "2026-11-29");
    assert.equal(beforeConfirm.needsVerificationCount >= 1 || beforeConfirm.missingCount >= 1, true);

    const confirmed = confirmUserDocumentDetails({
      userId: student.id,
      documentId: doc.id,
      verificationStatus: "confirmed",
      confirmedFields: {
        fullName: "Priya Nair Confirmed",
        institution: "COEP Technological University",
        annualIncomeInr: 240000,
        extractionMethod: "pdf_text",
        confidenceNote: "Verified by unit test",
      },
      providerScope: "general_verified",
      syncToProfile: true,
    });
    assert.equal(confirmed?.verificationStatus, "confirmed");
    const syncedProfile = getProfileByUserId(student.id);
    assert.equal(syncedProfile?.fullName, "Priya Nair Confirmed");
    assert.equal(syncedProfile?.institution, "COEP Technological University");
    assert.equal(syncedProfile?.annualFamilyIncomeInr, 240000);

    const expiredDoc = { ...confirmed!, expiryDate: "2025-01-01" };
    const afterExpire = matchDocumentsForOpportunity(opp, [expiredDoc], "2026-11-29");
    assert.ok(afterExpire.expiredCount >= 1 || afterExpire.missingCount >= 1);

    deleteUserDocument(student.id, doc.id);
  });

  it("handles external portal submission confirmation, RSS/candidate ingestion, matching student alerts, and reports", () => {
    const rssXml = `<rss version="2.0"><channel>
      <item>
        <title>AICTE Saksham Scholarship 2027</title>
        <link>https://scholarships.gov.in/saksham-2027</link>
        <description>Official scheme for technical students</description>
      </item>
      <item>
        <title>Blocked Local SSRF Link</title>
        <link>http://127.0.0.1:8080/internal</link>
        <description>Should be filtered out</description>
      </item>
    </channel></rss>`;
    const feedItems = parseRssOrAtomFeed(rssXml);
    assert.equal(feedItems.length, 1);
    assert.equal(feedItems[0].title, "AICTE Saksham Scholarship 2027");

    assert.ok(listOpportunitySources().length >= 4);

    const first = ingestCandidateRecord({
      sourceId: null,
      title: "AICTE Saksham Test Scheme 2027",
      organization: "AICTE",
      category: "scholarship",
      summary: "Support for Indian students",
      officialUrl: "https://scholarships.gov.in/saksham-test-2027",
      deadline: "2027-06-30",
      deadlineType: "fixed",
      verificationStatus: "source_verified",
      sourceHttpStatus: 200,
    });
    assert.equal(first.duplicate, false);
    assert.ok(first.candidate);

    const dup = ingestCandidateRecord({
      sourceId: null,
      title: "AICTE Saksham Test Scheme 2027",
      organization: "AICTE",
      summary: "Duplicate test",
      officialUrl: "https://scholarships.gov.in/saksham-test-2027",
    });
    assert.equal(dup.duplicate, true);

    const adminUser = createUserAccount(
      `admin-${Date.now()}@nayora.test`,
      "AdminPass!2026",
      "Admin Reviewer"
    );
    const promoted = promoteUserRole(adminUser.id, "admin");
    assert.equal(promoted, true);
    const adminAuth = authenticateUser(adminUser.email, "AdminPass!2026");
    assert.equal(adminAuth?.role, "admin");

    const studentUser = createUserAccount(
      `match-${Date.now()}@nayora.test`,
      "StudentPass!2026",
      "Match Student"
    );
    upsertProfile(studentUser.id, {
      fullName: "Match Student",
      educationLevel: "undergraduate",
      institution: "IIT Bombay",
      fieldOfStudy: "Mechanical Engineering",
      yearOfStudy: "2nd Year",
      graduationYear: 2028,
      gpaRaw: 8.5,
      gpaScale: "10.0",
      age: 19,
      annualFamilyIncomeInr: 200000,
      country: "India",
      stateRegion: "Maharashtra",
      district: "Mumbai",
      city: "Mumbai",
      cityTier: "tier_1",
      citizenship: "India",
      interests: ["Engineering"],
      skills: ["CAD"],
      opportunityPreferences: ["scholarship"],
      firstGeneration: false,
      financialNeedEligible: true,
      underrepresentedStem: false,
      remoteOnly: false,
    });

    const published = approveAndPublishCandidate({
      candidateId: first.candidate!.id,
      reviewerUserId: adminUser.id,
      markVerified: true,
      reviewerNotes: "Verified in automated suite",
    });
    assert.ok(published);
    assert.ok(published.notifiedStudents >= 1);

    const notifs = listInAppNotifications(studentUser.id, "2026-11-29");
    assert.ok(
      notifs.some(
        (n) =>
          n.type === "new_opportunity" &&
          n.href === `/opportunities/${published.slug}`
      )
    );

    const extApp = createOrGetApplication(
      studentUser.id,
      published.opportunityId,
      "high"
    );
    const confirmedExt = confirmExternalSubmission(
      studentUser.id,
      extApp.id,
      "NSP-ACK-77410",
      "Submitted externally"
    );
    assert.equal(confirmedExt?.status, "submitted");
    assert.equal(confirmedExt?.referenceId, "NSP-ACK-77410");

    const rep = submitOpportunityReport({
      opportunityId: published.opportunityId,
      userId: studentUser.id,
      reason: "wrong_deadline",
      details: "Deadline extended on official portal circular.",
    });
    assert.equal(rep.status, "open");
    assert.ok(listOpportunityReports().some((r) => r.id === rep.id));
    assert.equal(
      resolveOpportunityReport(rep.id, "resolved", "Updated deadline."),
      true
    );
  });

  it("validates Vercel daily cron schedule, RSS opportunity relevance filtering, URL check boundaries, and Turso normalization", async () => {
    const vercelCfg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8")
    ) as { crons?: Array<{ path: string; schedule: string }> };
    assert.ok(Array.isArray(vercelCfg.crons) && vercelCfg.crons.length >= 1);
    assert.equal(vercelCfg.crons![0].path, "/api/cron/ingest");
    assert.equal(vercelCfg.crons![0].schedule, "0 6 * * *");

    assert.equal(
      isStudentOpportunityRelevantText(
        "AICTE Pragati Scholarship Scheme Open for 2026-27",
        "Eligible girl students can submit applications."
      ),
      true
    );
    assert.equal(
      isStudentOpportunityRelevantText(
        "Indian Railways Approves Final Location Survey for New Line",
        "Ministry of Railways update."
      ),
      false
    );

    const urlCheck = await verifyPublishedOpportunityUrls(4);
    assert.equal(urlCheck.flaggedCount, 0);

    assert.equal(
      normalizeTursoHttpEndpoint("libsql://nayora-prod.turso.io"),
      "https://nayora-prod.turso.io/v2/pipeline"
    );
    const pullUnset = await pullCatalogFromTursoToLocalSqlite(true);
    assert.equal(pullUnset.configured, false);
    const pushUnset = await pushCatalogAndLogsToTurso();
    assert.equal(pushUnset.configured, false);
  });

  it("enforces OTP format checks, missing-provider honesty, hashed storage, cooldown, lockout, and user isolation", async () => {
    assert.equal(validateEmailAddress("invalid").ok, false);
    assert.equal(validateEmailAddress(DEMO_ACCOUNT_CREDENTIALS.email).ok, false);
    assert.equal(validateEmailAddress("Riya.Patel@college.edu").ok, true);
    assert.equal(validateMobileNumber("9876543210").ok, false);
    assert.equal(validateMobileNumber("+911234567890").ok, false);
    assert.equal(validateMobileNumber("+91 98765 43210").ok, true);

    const savedResend = process.env.RESEND_API_KEY;
    const savedSid = process.env.TWILIO_ACCOUNT_SID;
    const savedToken = process.env.TWILIO_AUTH_TOKEN;
    const savedVerifySid = process.env.TWILIO_VERIFY_SERVICE_SID;
    const savedFrom = process.env.TWILIO_FROM_NUMBER;
    const savedFetch = globalThis.fetch;

    delete process.env.RESEND_API_KEY;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_VERIFY_SERVICE_SID;
    delete process.env.TWILIO_FROM_NUMBER;
    clearOtpRateLimitsForTests();

    try {
      const noEmailProv = await requestEmailOtp({
        email: "newstudent@college.edu",
        intent: "register",
        displayName: "Riya Patel",
      });
      assert.equal(noEmailProv.ok, false);
      assert.equal(noEmailProv.httpStatus, 503);
      assert.equal(noEmailProv.missingCredentials, true);

      const noSmsProv = await requestSmsOtp({
        phone: "+919876543210",
        intent: "register",
        displayName: "Riya Patel",
      });
      assert.equal(noSmsProv.ok, false);
      assert.equal(noSmsProv.httpStatus, 503);
      assert.equal(noSmsProv.missingCredentials, true);

      // Test full hashed OTP lifecycle + provider payload dispatch using mocked fetch
      let capturedEmailCode = "";
      let capturedSmsCode = "";
      process.env.RESEND_API_KEY = "re_test_key";
      process.env.TWILIO_ACCOUNT_SID = "AC_test_sid";
      process.env.TWILIO_AUTH_TOKEN = "twilio_test_token";
      process.env.TWILIO_FROM_NUMBER = "+15005550006";

      globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
        const url = String(input);
        const rawBody = typeof init?.body === "string" ? init.body : "";
        if (url.includes("api.resend.com/emails")) {
          const m = rawBody.match(/\b(\d{6})\b/);
          if (m) capturedEmailCode = m[1];
          return new Response(JSON.stringify({ id: "email-mock-1" }), { status: 200 });
        }
        if (url.includes("api.twilio.com")) {
          const m = decodeURIComponent(rawBody).match(/\b(\d{6})\b/);
          if (m) capturedSmsCode = m[1];
          return new Response(JSON.stringify({ sid: "SM_mock_1" }), { status: 201 });
        }
        throw new Error(`Unexpected fetch in OTP test: ${url}`);
      }) as typeof fetch;

      const sentEmail = await requestEmailOtp({
        email: "riya.otp@college.edu",
        intent: "register",
        displayName: "Riya Patel",
        clientIp: "10.0.0.1",
      });
      assert.equal(sentEmail.ok, true);
      assert.ok(sentEmail.challengeId);
      assert.match(capturedEmailCode, /^\d{6}$/);

      // Plaintext OTP must never exist in SQLite storage
      const db = getDb();
      const storedRow = db
        .prepare(`SELECT code_hash, destination FROM auth_otp_challenges WHERE id = ?`)
        .get(sentEmail.challengeId!) as { code_hash: string; destination: string };
      assert.notEqual(storedRow.code_hash, capturedEmailCode);
      assert.equal(storedRow.code_hash.length, 64);

      // Cooldown blocks immediate resend
      const cooldownHit = await requestEmailOtp({
        email: "riya.otp@college.edu",
        intent: "register",
        displayName: "Riya Patel",
        clientIp: "10.0.0.1",
      });
      assert.equal(cooldownHit.ok, false);
      assert.equal(cooldownHit.httpStatus, 429);

      // Wrong OTP increments attempts; 5 failed attempts locks challenge
      for (let i = 0; i < 4; i++) {
        const wrong = await verifyOtpChallenge({
          challengeId: sentEmail.challengeId!,
          channel: "email",
          destination: "riya.otp@college.edu",
          code: "000000",
        });
        assert.equal(wrong.ok, false);
        assert.equal(wrong.httpStatus, 401);
      }
      const fifthWrong = await verifyOtpChallenge({
        challengeId: sentEmail.challengeId!,
        channel: "email",
        destination: "riya.otp@college.edu",
        code: "000000",
      });
      assert.equal(fifthWrong.ok, false);
      assert.equal(fifthWrong.httpStatus, 401);

      const lockedAttempt = await verifyOtpChallenge({
        challengeId: sentEmail.challengeId!,
        channel: "email",
        destination: "riya.otp@college.edu",
        code: capturedEmailCode,
      });
      assert.equal(lockedAttempt.ok, false);
      assert.equal(lockedAttempt.httpStatus, 429);

      // New challenge via Mobile SMS OTP succeeds, creates isolated user, blocks duplicates & replay
      const sentSms = await requestSmsOtp({
        phone: "+91 98765 43210",
        intent: "register",
        displayName: "Riya Mobile",
        clientIp: "10.0.0.2",
      });
      assert.equal(sentSms.ok, true);
      assert.match(capturedSmsCode, /^\d{6}$/);

      const verifiedSms = await verifyOtpChallenge({
        challengeId: sentSms.challengeId!,
        channel: "sms",
        destination: "+919876543210",
        code: capturedSmsCode,
      });
      assert.equal(verifiedSms.ok, true);
      assert.equal(verifiedSms.isNewAccount, true);
      assert.equal(verifiedSms.user?.isDemo, false);
      assert.equal(verifiedSms.user?.phone, "+919876543210");
      assert.equal(verifiedSms.user?.phoneVerified, true);
      assert.equal(verifiedSms.profile, null);
      assert.equal(listSavedOpportunities(verifiedSms.user!.id).length, 0);
      assert.equal(listApplications(verifiedSms.user!.id).length, 0);

      // Single-use replay fails
      const replay = await verifyOtpChallenge({
        challengeId: sentSms.challengeId!,
        channel: "sms",
        destination: "+919876543210",
        code: capturedSmsCode,
      });
      assert.equal(replay.ok, false);
      assert.equal(replay.httpStatus, 400);

      // Duplicate mobile registration blocked cleanly
      const dupSms = await requestSmsOtp({
        phone: "+919876543210",
        intent: "register",
        displayName: "Duplicate Student",
        clientIp: "10.0.0.3",
      });
      assert.equal(dupSms.ok, false);
      assert.equal(dupSms.httpStatus, 409);

      // Resend testing sender (onboarding@resend.dev) & error handling (403 restriction, RESEND_TEST_OWNER_EMAIL)
      const savedEmailFrom = process.env.EMAIL_FROM;
      const savedNayoraFrom = process.env.NAYORA_EMAIL_FROM;
      const savedTestOwner = process.env.RESEND_TEST_OWNER_EMAIL;
      delete process.env.EMAIL_FROM;
      process.env.NAYORA_EMAIL_FROM = "onboarding@resend.dev";
      process.env.RESEND_TEST_OWNER_EMAIL = "owner@resend-test.example";
      try {
        const senderCfg = getConfiguredEmailSender();
        assert.equal(senderCfg.fromEmail, "NAYORA <onboarding@resend.dev>");
        assert.equal(senderCfg.isTestingSender, true);
        assert.equal(getOtpProviderStatus().isTestingSender, true);

        const nonOwnerBlocked = await requestEmailOtp({
          email: "other.student@college.edu",
          intent: "register",
          displayName: "Other Student",
          clientIp: "10.0.0.5",
        });
        assert.equal(nonOwnerBlocked.ok, false);
        assert.equal(nonOwnerBlocked.httpStatus, 403);
        assert.match(nonOwnerBlocked.error || "", /owner email/i);

        delete process.env.RESEND_TEST_OWNER_EMAIL;
        globalThis.fetch = (async () =>
          new Response(
            JSON.stringify({
              name: "validation_error",
              message: "You can only send testing emails to your own email address.",
            }),
            { status: 403 }
          )) as typeof fetch;

        const domainBlocked = await requestEmailOtp({
          email: "external.student@college.edu",
          intent: "register",
          displayName: "External Student",
          clientIp: "10.0.0.4",
        });
        assert.equal(domainBlocked.ok, false);
        assert.equal(domainBlocked.httpStatus, 502);
        assert.match(domainBlocked.error || "", /onboarding@resend\.dev|owner email/i);
        assert.doesNotMatch(domainBlocked.error || "", /re_test_key/i);
      } finally {
        if (savedEmailFrom === undefined) delete process.env.EMAIL_FROM;
        else process.env.EMAIL_FROM = savedEmailFrom;
        if (savedNayoraFrom === undefined) delete process.env.NAYORA_EMAIL_FROM;
        else process.env.NAYORA_EMAIL_FROM = savedNayoraFrom;
        if (savedTestOwner === undefined) delete process.env.RESEND_TEST_OWNER_EMAIL;
        else process.env.RESEND_TEST_OWNER_EMAIL = savedTestOwner;
      }

      // Stream backend without key emits clean branded error without technical leak
      const savedGem = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      try {
        const streamErr = await streamOpportunityCopilot({
          actionType: "custom_question",
          message: "Help me apply",
          profile: null,
          opportunity: null,
          evaluation: null,
          onChunk: () => {},
        });
        assert.equal(streamErr.httpStatus, 503);
        assert.doesNotMatch(streamErr.error || "", /gemini|api[_ ]?key|\.env/i);
      } finally {
        if (savedGem !== undefined) process.env.GEMINI_API_KEY = savedGem;
      }
    } finally {
      globalThis.fetch = savedFetch;
      clearOtpRateLimitsForTests();
      if (savedResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = savedResend;
      if (savedSid === undefined) delete process.env.TWILIO_ACCOUNT_SID;
      else process.env.TWILIO_ACCOUNT_SID = savedSid;
      if (savedToken === undefined) delete process.env.TWILIO_AUTH_TOKEN;
      else process.env.TWILIO_AUTH_TOKEN = savedToken;
      if (savedVerifySid === undefined) delete process.env.TWILIO_VERIFY_SERVICE_SID;
      else process.env.TWILIO_VERIFY_SERVICE_SID = savedVerifySid;
      if (savedFrom === undefined) delete process.env.TWILIO_FROM_NUMBER;
      else process.env.TWILIO_FROM_NUMBER = savedFrom;
    }
  });

  it("supports open public student registration across distinct external email recipients in production mode", async () => {
    assert.equal(validateEmailAddress(DEMO_ACCOUNT_CREDENTIALS.email).ok, false);
    assert.equal(validateEmailAddress("919876543210@phone.nayora.local").ok, false);

    const savedVercelEnv = process.env.VERCEL_ENV;
    const savedResend = process.env.RESEND_API_KEY;
    const savedEmailFrom = process.env.EMAIL_FROM;
    const savedNayoraFrom = process.env.NAYORA_EMAIL_FROM;
    const savedTestOwner = process.env.RESEND_TEST_OWNER_EMAIL;
    const savedFetch = globalThis.fetch;

    clearOtpRateLimitsForTests();
    try {
      process.env.VERCEL_ENV = "production";
      process.env.RESEND_API_KEY = "re_prod_test_key";
      process.env.RESEND_TEST_OWNER_EMAIL = "owner.personal@gmail.com";
      delete process.env.EMAIL_FROM;
      process.env.NAYORA_EMAIL_FROM = "onboarding@resend.dev";

      // Production must ignore testing owner restrictions and require a verified custom domain
      assert.equal(getAllowedResendTestEmail(), "");
      const pendingStatus = getOtpProviderStatus();
      assert.equal(pendingStatus.emailDomainPending, true);
      assert.equal(pendingStatus.emailConfigured, false);

      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify({ id: "unexpected" }), { status: 200 });
      }) as typeof fetch;

      const blockedPendingDomain = await requestEmailOtp({
        email: "ananya.verma@iitb.ac.in",
        intent: "register",
        displayName: "Ananya Verma",
        clientIp: "10.0.2.10",
      });
      assert.equal(blockedPendingDomain.ok, false);
      assert.equal(blockedPendingDomain.httpStatus, 503);
      assert.equal(fetchCalls, 0);

      // Once custom domain sender is configured in production, any valid external student email works
      process.env.NAYORA_EMAIL_FROM = "NAYORA <no-reply@mail.nayora.example>";
      const liveStatus = getOtpProviderStatus();
      assert.equal(liveStatus.emailDomainPending, false);
      assert.equal(liveStatus.emailConfigured, true);
      assert.equal(liveStatus.isTestingSender, false);

      const capturedPayloads: Array<{
        from: string;
        to: string[];
        otp: string;
      }> = [];

      globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
        const url = String(input);
        const rawBody = typeof init?.body === "string" ? init.body : "";
        if (url.includes("api.resend.com/emails")) {
          const parsed = JSON.parse(rawBody) as {
            from: string;
            to: string[];
            text?: string;
            html?: string;
          };
          const otpMatch = (parsed.text || parsed.html || "").match(/\b(\d{6})\b/);
          capturedPayloads.push({
            from: parsed.from,
            to: parsed.to,
            otp: otpMatch?.[1] || "",
          });
          return new Response(
            JSON.stringify({ id: `email-prod-${capturedPayloads.length}` }),
            { status: 200 }
          );
        }
        return new Response("unexpected url", { status: 500 });
      }) as typeof fetch;

      const req1 = await requestEmailOtp({
        email: "ananya.verma@iitb.ac.in",
        intent: "register",
        displayName: "Ananya Verma",
        clientIp: "10.0.2.11",
      });
      assert.equal(req1.ok, true);
      assert.ok(req1.challengeId);

      const req2 = await requestEmailOtp({
        email: "rohan.deshmukh@gmail.com",
        intent: "register",
        displayName: "Rohan Deshmukh",
        clientIp: "10.0.2.12",
      });
      assert.equal(req2.ok, true);
      assert.ok(req2.challengeId);

      assert.equal(capturedPayloads.length, 2);
      assert.equal(capturedPayloads[0].from, "NAYORA <no-reply@mail.nayora.example>");
      assert.deepEqual(capturedPayloads[0].to, ["ananya.verma@iitb.ac.in"]);
      assert.match(capturedPayloads[0].otp, /^\d{6}$/);

      assert.equal(capturedPayloads[1].from, "NAYORA <no-reply@mail.nayora.example>");
      assert.deepEqual(capturedPayloads[1].to, ["rohan.deshmukh@gmail.com"]);
      assert.match(capturedPayloads[1].otp, /^\d{6}$/);

      // Student 2 cannot verify with Student 1's challenge ID or mismatched destination
      const crossMismatch = await verifyOtpChallenge({
        challengeId: req1.challengeId!,
        channel: "email",
        destination: "rohan.deshmukh@gmail.com",
        code: capturedPayloads[0].otp,
      });
      assert.equal(crossMismatch.ok, false);

      const ver1 = await verifyOtpChallenge({
        challengeId: req1.challengeId!,
        channel: "email",
        destination: "ananya.verma@iitb.ac.in",
        code: capturedPayloads[0].otp,
      });
      assert.equal(ver1.ok, true);
      assert.equal(ver1.isNewAccount, true);
      assert.equal(ver1.user?.email, "ananya.verma@iitb.ac.in");
      assert.equal(ver1.user?.emailVerified, true);
      assert.equal(ver1.user?.isDemo, false);
      assert.equal(ver1.user?.role, "student");

      const ver2 = await verifyOtpChallenge({
        challengeId: req2.challengeId!,
        channel: "email",
        destination: "rohan.deshmukh@gmail.com",
        code: capturedPayloads[1].otp,
      });
      assert.equal(ver2.ok, true);
      assert.equal(ver2.isNewAccount, true);
      assert.equal(ver2.user?.email, "rohan.deshmukh@gmail.com");
      assert.equal(ver2.user?.emailVerified, true);
      assert.equal(ver2.user?.isDemo, false);
      assert.equal(ver2.user?.role, "student");

      assert.notEqual(ver1.user!.id, ver2.user!.id);

      // Independent profiles & saved state remain strictly isolated per student
      upsertProfile(ver1.user!.id, {
        fullName: "Ananya Verma",
        educationLevel: "undergraduate",
        institution: "IIT Bombay",
        fieldOfStudy: "Computer Science",
        yearOfStudy: "3rd Year",
        graduationYear: 2027,
        gpaRaw: 9.1,
        gpaScale: "10.0",
        age: 20,
        annualFamilyIncomeInr: 450000,
        country: "India",
        stateRegion: "Maharashtra",
        district: "Mumbai",
        city: "Mumbai",
        cityTier: "tier_1",
        citizenship: "India",
        interests: ["AI Research"],
        skills: ["Python"],
        opportunityPreferences: ["internship"],
        firstGeneration: false,
        financialNeedEligible: true,
        underrepresentedStem: true,
        remoteOnly: false,
      });
      saveOpportunityForUser(
        ver1.user!.id,
        SEED_OPPORTUNITIES[0].id,
        "Ananya private save"
      );
      assert.equal(listSavedOpportunities(ver1.user!.id).length, 1);
      assert.equal(listSavedOpportunities(ver2.user!.id).length, 0);
      assert.equal(getProfileByUserId(ver1.user!.id)?.fullName, "Ananya Verma");
      assert.equal(getProfileByUserId(ver2.user!.id), null);
    } finally {
      globalThis.fetch = savedFetch;
      clearOtpRateLimitsForTests();
      if (savedVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = savedVercelEnv;
      if (savedResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = savedResend;
      if (savedEmailFrom === undefined) delete process.env.EMAIL_FROM;
      else process.env.EMAIL_FROM = savedEmailFrom;
      if (savedNayoraFrom === undefined) delete process.env.NAYORA_EMAIL_FROM;
      else process.env.NAYORA_EMAIL_FROM = savedNayoraFrom;
      if (savedTestOwner === undefined) delete process.env.RESEND_TEST_OWNER_EMAIL;
      else process.env.RESEND_TEST_OWNER_EMAIL = savedTestOwner;
    }
  });
});

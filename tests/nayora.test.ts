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
  listRecentlyViewed,
  listSavedOpportunities,
  listSearchHistory,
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
import { signSessionToken, verifySessionToken } from "../src/lib/session-token.ts";
import {
  DEFAULT_GEMINI_MODEL,
  getCopilotConfigurationStatus,
  getServerGeminiApiKey,
  runOpportunityCopilot,
} from "../src/lib/copilot.ts";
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

  it("reads strictly process.env.GEMINI_API_KEY on server, uses fast Flash-Lite model, and avoids false live claims", async () => {
    assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");

    const savedGemini = process.env.GEMINI_API_KEY;
    const savedGoogle = process.env.GOOGLE_API_KEY;
    const savedOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.GOOGLE_API_KEY = "AIzaSy-should-not-be-used-as-gemini-key";

    try {
      assert.equal(getServerGeminiApiKey(), "");
      const status = getCopilotConfigurationStatus();
      assert.equal(status.configured, false);
      assert.equal(status.provider, "demo");

      const strictRes = await runOpportunityCopilot({
        actionType: "custom_question",
        message: "What is NAYORA?",
        profile: null,
        opportunity: null,
        evaluation: null,
        allowDemoFallback: false,
      });
      assert.equal(strictRes.reply, "");
      assert.equal(strictRes.httpStatus, 503);
      assert.equal(strictRes.isSimulated, false);
      assert.doesNotMatch(strictRes.error || "", /AIzaSy/i);
    } finally {
      if (savedGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = savedGemini;
      if (savedGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = savedGoogle;
      if (savedOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = savedOpenAi;
    }
  });
});

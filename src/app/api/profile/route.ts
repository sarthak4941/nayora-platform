import { NextResponse } from "next/server";
import {
  getSessionCookieOptions,
  getSessionUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import {
  createUserAccount,
  getProfileByUserId,
  upsertProfile,
} from "@/lib/repository";
import { pushUserWorkspaceToTurso } from "@/lib/turso";
import type {
  CityTier,
  EducationLevel,
  GpaScale,
  OpportunityCategory,
} from "@/types";

const VALID_EDUCATION_LEVELS: EducationLevel[] = [
  "school",
  "iti",
  "diploma_polytechnic",
  "undergraduate",
  "postgraduate",
  "doctoral",
  "skill_program",
  "recent_graduate",
];

const VALID_SCALES: GpaScale[] = ["4.0", "10.0", "100"];
const VALID_TIERS: CityTier[] = ["tier_1", "tier_2", "tier_3_town", "rural"];
const VALID_CATEGORIES: OpportunityCategory[] = [
  "scholarship",
  "internship",
  "fellowship",
  "competition",
  "government_scheme",
  "mentorship",
  "skill_development",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Not authenticated", profile: null },
      { status: 401 }
    );
  }
  const profile = getProfileByUserId(user.id);
  return NextResponse.json({ user, profile });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;

    const fullName = String(body.fullName ?? "").trim();
    const phone = String(body.phone ?? "").trim().slice(0, 24);
    const educationLevel = String(body.educationLevel ?? "").trim();
    const institution = String(body.institution ?? "").trim();
    const fieldOfStudy = String(body.fieldOfStudy ?? "").trim();
    const yearOfStudy = String(body.yearOfStudy ?? "").trim();
    const country = String(body.country ?? "India").trim() || "India";
    const stateRegion = String(body.stateRegion ?? "").trim();
    const district = String(body.district ?? "").trim();
    const city = String(body.city ?? "").trim();
    const cityTier = VALID_TIERS.includes(body.cityTier as CityTier)
      ? (body.cityTier as CityTier)
      : "";
    const citizenship = String(body.citizenship ?? "").trim() || country;

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name must be at least 2 characters." },
        { status: 400 }
      );
    }
    if (!VALID_EDUCATION_LEVELS.includes(educationLevel as EducationLevel)) {
      return NextResponse.json(
        { error: "Please select a valid education level." },
        { status: 400 }
      );
    }
    if (!institution) {
      return NextResponse.json(
        { error: "Please enter your school, ITI, polytechnic, or college." },
        { status: 400 }
      );
    }
    if (!fieldOfStudy) {
      return NextResponse.json(
        { error: "Please enter your course, trade, or field of study." },
        { status: 400 }
      );
    }

    const gpaScale = (
      VALID_SCALES.includes(body.gpaScale as GpaScale) ? body.gpaScale : "10.0"
    ) as GpaScale;

    let gpaRaw: number | null = null;
    if (
      body.gpaRaw !== null &&
      body.gpaRaw !== undefined &&
      String(body.gpaRaw).trim() !== ""
    ) {
      const parsed = Number(body.gpaRaw);
      const maxForScale =
        gpaScale === "4.0" ? 4.0 : gpaScale === "10.0" ? 10.0 : 100;
      if (Number.isNaN(parsed) || parsed < 0 || parsed > maxForScale) {
        return NextResponse.json(
          {
            error: `Academic score must be between 0 and ${maxForScale} on the ${gpaScale} scale.`,
          },
          { status: 400 }
        );
      }
      gpaRaw = parsed;
    }

    let graduationYear: number | null = null;
    if (
      body.graduationYear !== null &&
      body.graduationYear !== undefined &&
      String(body.graduationYear).trim() !== ""
    ) {
      const parsedYear = Number(body.graduationYear);
      if (Number.isNaN(parsedYear) || parsedYear < 2015 || parsedYear > 2036) {
        return NextResponse.json(
          { error: "Graduation year must be between 2015 and 2036." },
          { status: 400 }
        );
      }
      graduationYear = parsedYear;
    }

    let age: number | null = null;
    if (
      body.age !== null &&
      body.age !== undefined &&
      String(body.age).trim() !== ""
    ) {
      const parsedAge = Number(body.age);
      if (
        Number.isNaN(parsedAge) ||
        !Number.isInteger(parsedAge) ||
        parsedAge < 12 ||
        parsedAge > 65
      ) {
        return NextResponse.json(
          { error: "Age must be a whole number between 12 and 65." },
          { status: 400 }
        );
      }
      age = parsedAge;
    }

    let annualFamilyIncomeInr: number | null = null;
    if (
      body.annualFamilyIncomeInr !== null &&
      body.annualFamilyIncomeInr !== undefined &&
      String(body.annualFamilyIncomeInr).trim() !== ""
    ) {
      const parsedInc = Number(body.annualFamilyIncomeInr);
      if (Number.isNaN(parsedInc) || parsedInc < 0 || parsedInc > 100000000) {
        return NextResponse.json(
          { error: "Annual family income must be a valid non-negative INR figure." },
          { status: 400 }
        );
      }
      annualFamilyIncomeInr = Math.round(parsedInc);
    }

    const interests = Array.isArray(body.interests)
      ? body.interests.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const skills = Array.isArray(body.skills)
      ? body.skills.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const opportunityPreferences = Array.isArray(body.opportunityPreferences)
      ? (body.opportunityPreferences.filter((x) =>
          VALID_CATEGORIES.includes(x as OpportunityCategory)
        ) as OpportunityCategory[])
      : [];

    const toTriBool = (val: unknown): boolean | null => {
      if (val === true || val === "true") return true;
      if (val === false || val === "false") return false;
      return null;
    };

    let user = await getSessionUser();
    let createdNewAccount = false;

    if (!user) {
      // Allow onboarding to register a real email + password account atomically
      const regEmail = String(body.accountEmail ?? "").trim().toLowerCase();
      const regPass = String(body.accountPassword ?? "");
      if (!regEmail || !EMAIL_RE.test(regEmail)) {
        return NextResponse.json(
          {
            error:
              "Please sign in or enter a valid email and password (8+ chars) to save your profile.",
          },
          { status: 401 }
        );
      }
      if (regPass.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters long." },
          { status: 400 }
        );
      }
      try {
        user = createUserAccount(regEmail, regPass, fullName);
        createdNewAccount = true;
      } catch (err) {
        if (err instanceof Error && err.message === "EMAIL_EXISTS") {
          return NextResponse.json(
            {
              error:
                "That email is already registered. Please sign in first, then update your profile.",
            },
            { status: 409 }
          );
        }
        throw err;
      }
    }

    const profile = upsertProfile(user.id, {
      fullName,
      phone,
      educationLevel: educationLevel as EducationLevel,
      institution,
      fieldOfStudy,
      yearOfStudy,
      graduationYear,
      gpaRaw,
      gpaScale,
      age,
      annualFamilyIncomeInr,
      country,
      stateRegion,
      district,
      city,
      cityTier,
      citizenship,
      interests,
      skills,
      opportunityPreferences,
      firstGeneration: toTriBool(body.firstGeneration),
      financialNeedEligible: toTriBool(body.financialNeedEligible),
      underrepresentedStem: toTriBool(body.underrepresentedStem),
      remoteOnly: Boolean(body.remoteOnly),
      onboardingCompleted: true,
    });

    await pushUserWorkspaceToTurso(user.id);

    const response = NextResponse.json({
      ok: true,
      user,
      profile,
    });

    if (createdNewAccount) {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(user.id),
        getSessionCookieOptions(request)
      );
    }

    return response;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to save student profile.",
      },
      { status: 500 }
    );
  }
}

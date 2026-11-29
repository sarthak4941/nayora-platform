import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  evaluateEligibility,
  normalizeGpaToPercent,
} from "@/lib/eligibility";
import {
  getAllOpportunities,
  getOpportunityBySlugOrId,
  getProfileByUserId,
} from "@/lib/repository";
import type {
  CityTier,
  EducationLevel,
  GpaScale,
  StudentProfile,
} from "@/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      opportunityId?: string;
      profileOverride?: Partial<StudentProfile>;
    };

    const user = await getSessionUser();
    const savedProfile = user ? getProfileByUserId(user.id) : null;

    let effectiveProfile: StudentProfile | null = savedProfile;

    if (body.profileOverride) {
      const ov = body.profileOverride;
      const gpaScale: GpaScale =
        ov.gpaScale === "4.0" || ov.gpaScale === "10.0" || ov.gpaScale === "100"
          ? ov.gpaScale
          : savedProfile?.gpaScale || "10.0";
      const gpaRaw =
        ov.gpaRaw !== undefined ? ov.gpaRaw : (savedProfile?.gpaRaw ?? null);

      effectiveProfile = {
        userId: savedProfile?.userId || "preview",
        fullName: ov.fullName ?? savedProfile?.fullName ?? "Preview Student",
        educationLevel:
          (ov.educationLevel as EducationLevel | "") ??
          savedProfile?.educationLevel ??
          "",
        institution: ov.institution ?? savedProfile?.institution ?? "",
        fieldOfStudy: ov.fieldOfStudy ?? savedProfile?.fieldOfStudy ?? "",
        yearOfStudy: ov.yearOfStudy ?? savedProfile?.yearOfStudy ?? "",
        graduationYear:
          ov.graduationYear ?? savedProfile?.graduationYear ?? null,
        gpaRaw,
        gpaScale,
        gpaNormalizedPercent: normalizeGpaToPercent(gpaRaw, gpaScale),
        age: ov.age !== undefined ? ov.age : (savedProfile?.age ?? null),
        annualFamilyIncomeInr:
          ov.annualFamilyIncomeInr !== undefined
            ? ov.annualFamilyIncomeInr
            : (savedProfile?.annualFamilyIncomeInr ?? null),
        country: ov.country ?? savedProfile?.country ?? "India",
        stateRegion: ov.stateRegion ?? savedProfile?.stateRegion ?? "",
        district: ov.district ?? savedProfile?.district ?? "",
        city: ov.city ?? savedProfile?.city ?? "",
        cityTier: (ov.cityTier as CityTier | "") ?? savedProfile?.cityTier ?? "",
        citizenship: ov.citizenship ?? savedProfile?.citizenship ?? "India",
        interests: ov.interests ?? savedProfile?.interests ?? [],
        skills: ov.skills ?? savedProfile?.skills ?? [],
        opportunityPreferences:
          ov.opportunityPreferences ??
          savedProfile?.opportunityPreferences ??
          [],
        firstGeneration:
          ov.firstGeneration !== undefined
            ? ov.firstGeneration
            : (savedProfile?.firstGeneration ?? null),
        financialNeedEligible:
          ov.financialNeedEligible !== undefined
            ? ov.financialNeedEligible
            : (savedProfile?.financialNeedEligible ?? null),
        underrepresentedStem:
          ov.underrepresentedStem !== undefined
            ? ov.underrepresentedStem
            : (savedProfile?.underrepresentedStem ?? null),
        remoteOnly:
          ov.remoteOnly !== undefined
            ? Boolean(ov.remoteOnly)
            : (savedProfile?.remoteOnly ?? false),
        onboardingCompleted: true,
        updatedAt: new Date().toISOString(),
      };
    }

    if (body.opportunityId) {
      const opp = getOpportunityBySlugOrId(body.opportunityId);
      if (!opp) {
        return NextResponse.json(
          { error: "Opportunity not found." },
          { status: 404 }
        );
      }
      return NextResponse.json({
        results: [
          {
            opportunity: opp,
            evaluation: evaluateEligibility(effectiveProfile, opp),
          },
        ],
      });
    }

    const all = getAllOpportunities();
    const results = all.map((opportunity) => ({
      opportunity,
      evaluation: evaluateEligibility(effectiveProfile, opportunity),
    }));

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json(
      { error: "Failed to run eligibility check." },
      { status: 500 }
    );
  }
}

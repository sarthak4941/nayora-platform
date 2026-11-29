import type {
  EducationLevel,
  EligibilityEvaluation,
  EligibilityRule,
  GpaScale,
  Opportunity,
  OpportunityCategory,
  RuleEvaluation,
  StudentProfile,
} from "../types/index.ts";
import { formatInr } from "./india-data.ts";

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  school: "School Student (Classes 9–12 / Senior Secondary)",
  iti: "ITI / Industrial Training Institute Student",
  diploma_polytechnic: "Diploma / Polytechnic Student",
  undergraduate: "Undergraduate (B.Tech / B.Sc / B.A / B.Com / Integrated)",
  postgraduate: "Postgraduate (M.Tech / M.Sc / MBA / M.A)",
  doctoral: "Doctoral (PhD / Research Scholar)",
  skill_program: "Skill-Development / Vocational Trainee",
  recent_graduate: "Fresh Graduate (Within 2 Years)",
};

export const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  scholarship: "Scholarships",
  internship: "Internships",
  fellowship: "Fellowships",
  competition: "Competitions",
  government_scheme: "Government Schemes",
  mentorship: "Mentorship Programmes",
  skill_development: "Skill Development",
};

export function normalizeGpaToPercent(
  gpaRaw: number | null | undefined,
  scale: GpaScale
): number | null {
  if (gpaRaw === null || gpaRaw === undefined || Number.isNaN(gpaRaw)) {
    return null;
  }
  if (gpaRaw < 0) return null;
  if (scale === "4.0") {
    return Math.min(100, Math.round((gpaRaw / 4.0) * 1000) / 10);
  }
  if (scale === "10.0") {
    return Math.min(100, Math.round((gpaRaw / 10.0) * 1000) / 10);
  }
  return Math.min(100, Math.round(gpaRaw * 10) / 10);
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function formatExpectedValues(rule: EligibilityRule): string {
  if (Array.isArray(rule.expectedValues)) {
    if (rule.ruleKey === "education_level") {
      return rule.expectedValues
        .map((v) => EDUCATION_LEVEL_LABELS[v as EducationLevel] ?? v)
        .join(", ");
    }
    return rule.expectedValues.join(", ");
  }
  if (typeof rule.expectedValues === "number") {
    if (rule.ruleKey === "min_gpa_percent") {
      const pct = rule.expectedValues;
      const gpa4 = (pct / 25).toFixed(2);
      const cgpa10 = (pct / 10).toFixed(1);
      return `${pct}% (${cgpa10}/10.0 CGPA or ${gpa4}/4.0 GPA)`;
    }
    if (rule.ruleKey === "max_income_inr") {
      return `Annual family income ≤ ${formatInr(rule.expectedValues)}`;
    }
    return String(rule.expectedValues);
  }
  if (
    typeof rule.expectedValues === "object" &&
    rule.expectedValues !== null &&
    !Array.isArray(rule.expectedValues)
  ) {
    const { min, max } = rule.expectedValues;
    if (min !== undefined && max !== undefined) return `${min} to ${max} years`;
    if (min !== undefined) return `${min}+ years`;
    if (max !== undefined) return `Up to ${max} years`;
    return "Any age";
  }
  return rule.expectedValues ? "Yes (Required)" : "Any";
}

function getProfileFieldLabelForRule(
  ruleKey: EligibilityRule["ruleKey"]
): string {
  switch (ruleKey) {
    case "education_level":
      return "Education Level";
    case "min_gpa_percent":
      return "Academic Score / Percentage / CGPA";
    case "max_income_inr":
      return "Annual Family Income (INR)";
    case "age_range":
      return "Age";
    case "country_or_citizenship":
      return "Country & Citizenship";
    case "state_domicile":
      return "State / Union Territory";
    case "field_of_study":
      return "Course / Field of Study";
    case "year_of_study":
      return "Current Year / Class";
    case "first_generation":
      return "First-Generation Student Status";
    case "financial_need":
      return "Financial Need Declaration";
    case "underrepresented_stem":
      return "STEM Access Background";
    case "skills_any":
      return "Skills";
    case "interests_any":
      return "Interests";
    case "location_mode":
      return "Remote / On-Site Preference";
  }
}

/**
 * Deterministic, rule-based eligibility evaluator.
 * Never delegates eligibility status decisions to an AI model.
 */
export function evaluateSingleRule(
  profile: StudentProfile | null,
  rule: EligibilityRule
): RuleEvaluation {
  const expectedValueLabel = formatExpectedValues(rule);

  if (!profile) {
    return {
      ruleId: rule.id,
      ruleKey: rule.ruleKey,
      label: rule.label,
      severity: rule.severity,
      status: "missing_info",
      studentValueLabel: "No student profile created",
      expectedValueLabel,
      plainExplanation: `Provide your ${getProfileFieldLabelForRule(
        rule.ruleKey
      ).toLowerCase()} to check this requirement.`,
    };
  }

  switch (rule.ruleKey) {
    case "education_level": {
      if (!profile.educationLevel) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not specified",
          expectedValueLabel,
          plainExplanation:
            "Your education level is not saved yet. Add it in your profile to verify eligibility.",
        };
      }
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const studentLabel =
        EDUCATION_LEVEL_LABELS[profile.educationLevel] ??
        profile.educationLevel;
      const met = allowed.includes(normalizeToken(profile.educationLevel));
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: studentLabel,
        expectedValueLabel,
        plainExplanation: met
          ? `Your education level (${studentLabel}) matches the eligible cohorts.`
          : `This opportunity requires ${expectedValueLabel}, whereas your profile lists ${studentLabel}.`,
      };
    }

    case "min_gpa_percent": {
      const minPct = Number(rule.expectedValues);
      const studentPct =
        profile.gpaNormalizedPercent ??
        normalizeGpaToPercent(profile.gpaRaw, profile.gpaScale);
      if (studentPct === null) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not provided",
          expectedValueLabel,
          plainExplanation: `Academic standing of at least ${expectedValueLabel} is needed. Enter your percentage, CGPA, or GPA to verify.`,
        };
      }
      const studentDisplay =
        profile.gpaRaw !== null
          ? `${profile.gpaRaw} / ${profile.gpaScale} (${studentPct}%)`
          : `${studentPct}%`;
      const met = studentPct >= minPct;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: studentDisplay,
        expectedValueLabel,
        plainExplanation: met
          ? `Your academic standing (${studentDisplay}) meets or exceeds the ${minPct}% requirement.`
          : `Your academic standing (${studentDisplay}) is below the required ${expectedValueLabel}.`,
      };
    }

    case "max_income_inr": {
      const maxInr = Number(rule.expectedValues);
      if (
        profile.annualFamilyIncomeInr === null ||
        profile.annualFamilyIncomeInr === undefined
      ) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not disclosed (optional)",
          expectedValueLabel,
          plainExplanation: `This program checks whether annual household income is within ${formatInr(
            maxInr
          )}. Add your approximate annual family income in your profile if you wish to verify.`,
        };
      }
      const met = profile.annualFamilyIncomeInr <= maxInr;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: formatInr(profile.annualFamilyIncomeInr),
        expectedValueLabel,
        plainExplanation: met
          ? `Your declared annual family income (${formatInr(
              profile.annualFamilyIncomeInr
            )}) is within the ${formatInr(maxInr)} ceiling.`
          : `Declared annual family income (${formatInr(
              profile.annualFamilyIncomeInr
            )}) exceeds the ${formatInr(maxInr)} limit.`,
      };
    }

    case "age_range": {
      if (profile.age === null || profile.age === undefined) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Age not specified",
          expectedValueLabel,
          plainExplanation: `This opportunity requires age within ${expectedValueLabel}. Add your age in your profile to confirm.`,
        };
      }
      const range =
        typeof rule.expectedValues === "object" &&
        rule.expectedValues !== null &&
        !Array.isArray(rule.expectedValues)
          ? rule.expectedValues
          : {};
      const aboveMin = range.min === undefined || profile.age >= range.min;
      const belowMax = range.max === undefined || profile.age <= range.max;
      const met = aboveMin && belowMax;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: `${profile.age} years`,
        expectedValueLabel,
        plainExplanation: met
          ? `Your age (${profile.age} years) fits within ${expectedValueLabel}.`
          : `Eligibility requires ${expectedValueLabel}; your profile lists ${profile.age} years.`,
      };
    }

    case "country_or_citizenship": {
      const country = normalizeToken(profile.country);
      const citizenship = normalizeToken(profile.citizenship);
      if (!country && !citizenship) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Location / citizenship not specified",
          expectedValueLabel,
          plainExplanation:
            "Add your country of study or citizenship to confirm geographic eligibility.",
        };
      }
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const studentLabel = [profile.country, profile.citizenship]
        .filter(Boolean)
        .join(" / ");
      const isGlobal = allowed.includes("global") || allowed.includes("all");
      const met =
        isGlobal ||
        (country !== "" &&
          allowed.some((a) => country.includes(a) || a.includes(country))) ||
        (citizenship !== "" &&
          allowed.some(
            (a) => citizenship.includes(a) || a.includes(citizenship)
          ));

      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: studentLabel,
        expectedValueLabel,
        plainExplanation: met
          ? `Your location/citizenship (${studentLabel}) is covered under ${expectedValueLabel}.`
          : `This opportunity is restricted to ${expectedValueLabel}, which does not match ${studentLabel}.`,
      };
    }

    case "state_domicile": {
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      if (allowed.includes("pan-india") || allowed.includes("global")) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "met",
          studentValueLabel: profile.stateRegion || profile.country || "India",
          expectedValueLabel,
          plainExplanation: `Open across all Indian states and union territories.`,
        };
      }
      const state = normalizeToken(profile.stateRegion);
      if (!state) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "State / UT not specified",
          expectedValueLabel,
          plainExplanation: `This program is scoped to ${expectedValueLabel}. Select your State or Union Territory in your profile.`,
        };
      }
      const met = allowed.some(
        (a) => state.includes(a) || a.includes(state)
      );
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.stateRegion,
        expectedValueLabel,
        plainExplanation: met
          ? `Your state (${profile.stateRegion}) is included in ${expectedValueLabel}.`
          : `This state-level cohort covers ${expectedValueLabel}, whereas your profile lists ${profile.stateRegion}.`,
      };
    }

    case "field_of_study": {
      const field = normalizeToken(profile.fieldOfStudy);
      if (!field) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not specified",
          expectedValueLabel,
          plainExplanation:
            "Add your course or field of study to confirm academic discipline alignment.",
        };
      }
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const isAny =
        allowed.includes("any") || allowed.includes("all disciplines");
      const met =
        isAny ||
        allowed.some((a) => field.includes(a) || a.includes(field));
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.fieldOfStudy,
        expectedValueLabel,
        plainExplanation: met
          ? `Your field of study (${profile.fieldOfStudy}) aligns with eligible courses.`
          : `Eligible courses are ${expectedValueLabel}; your profile lists ${profile.fieldOfStudy}.`,
      };
    }

    case "year_of_study": {
      const year = normalizeToken(profile.yearOfStudy);
      if (!year) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not specified",
          expectedValueLabel,
          plainExplanation:
            "Specify your current academic year or class (e.g., 2nd Year, Class 12) to verify cohort fit.",
        };
      }
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const met = allowed.some((a) => year.includes(a) || a.includes(year));
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.yearOfStudy,
        expectedValueLabel,
        plainExplanation: met
          ? `Your current stage (${profile.yearOfStudy}) fits the target cohort.`
          : `This opportunity targets ${expectedValueLabel}, while your profile indicates ${profile.yearOfStudy}.`,
      };
    }

    case "first_generation": {
      if (profile.firstGeneration === null) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not answered (optional)",
          expectedValueLabel,
          plainExplanation:
            "Indicate whether you are a first-generation college student in your profile to check this criterion.",
        };
      }
      const met = profile.firstGeneration === true;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.firstGeneration ? "Yes" : "No",
        expectedValueLabel,
        plainExplanation: met
          ? "Confirmed first-generation student status meets this access criterion."
          : "This pathway specifically supports first-generation college students.",
      };
    }

    case "financial_need": {
      if (profile.financialNeedEligible === null) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not answered (optional)",
          expectedValueLabel,
          plainExplanation:
            "Complete the optional financial-need indicator in your profile to verify need-based eligibility.",
        };
      }
      const met = profile.financialNeedEligible === true;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.financialNeedEligible ? "Yes" : "No",
        expectedValueLabel,
        plainExplanation: met
          ? "Financial need eligibility is indicated on your profile."
          : "This grant requires demonstrated financial need.",
      };
    }

    case "underrepresented_stem": {
      if (profile.underrepresentedStem === null) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "Not answered (optional)",
          expectedValueLabel,
          plainExplanation:
            "Answer the STEM access background preference in your profile to evaluate this rule.",
        };
      }
      const met = profile.underrepresentedStem === true;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.underrepresentedStem ? "Yes" : "No",
        expectedValueLabel,
        plainExplanation: met
          ? "Your STEM equity background matches this program's mandate."
          : "This fellowship is reserved for students from underrepresented backgrounds in STEM.",
      };
    }

    case "skills_any": {
      if (profile.skills.length === 0) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "No skills listed",
          expectedValueLabel,
          plainExplanation:
            "Add your technical, trade, or transferable skills to evaluate readiness.",
        };
      }
      const expected = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const studentSkills = profile.skills.map(normalizeToken);
      const matched = profile.skills.filter((s) =>
        expected.some(
          (e) => normalizeToken(s).includes(e) || e.includes(normalizeToken(s))
        )
      );
      const met =
        matched.length > 0 || studentSkills.some((s) => expected.includes(s));
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.skills.join(", "),
        expectedValueLabel,
        plainExplanation: met
          ? `Matched skill alignment: ${matched.join(", ")}.`
          : `None of your listed skills directly match (${expectedValueLabel}).`,
      };
    }

    case "interests_any": {
      if (profile.interests.length === 0) {
        return {
          ruleId: rule.id,
          ruleKey: rule.ruleKey,
          label: rule.label,
          severity: rule.severity,
          status: "missing_info",
          studentValueLabel: "No interests listed",
          expectedValueLabel,
          plainExplanation:
            "Add your academic or career interests to measure thematic fit.",
        };
      }
      const expected = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const matched = profile.interests.filter((item) =>
        expected.some(
          (e) =>
            normalizeToken(item).includes(e) || e.includes(normalizeToken(item))
        )
      );
      const met = matched.length > 0;
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel: profile.interests.join(", "),
        expectedValueLabel,
        plainExplanation: met
          ? `Your interests align around ${matched.join(", ")}.`
          : `Recommended focus areas are ${expectedValueLabel}.`,
      };
    }

    case "location_mode": {
      const allowed = Array.isArray(rule.expectedValues)
        ? rule.expectedValues.map(normalizeToken)
        : [];
      const studentPref = profile.remoteOnly ? "remote" : "flexible";
      const met = !profile.remoteOnly || allowed.includes("remote");
      return {
        ruleId: rule.id,
        ruleKey: rule.ruleKey,
        label: rule.label,
        severity: rule.severity,
        status: met ? "met" : "unmet",
        studentValueLabel:
          studentPref === "remote"
            ? "Remote only"
            : "Open to on-site / hybrid / remote",
        expectedValueLabel,
        plainExplanation: met
          ? "Delivery format matches your attendance preference."
          : "You selected remote-only opportunities, while this program requires on-site or hybrid attendance.",
      };
    }
  }
}

export function evaluateEligibility(
  profile: StudentProfile | null,
  opportunity: Opportunity
): EligibilityEvaluation {
  const sortedRules = [...opportunity.rules].sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
  const evaluations = sortedRules.map((rule) =>
    evaluateSingleRule(profile, rule)
  );

  const requiredRules = evaluations.filter((r) => r.severity === "required");
  const preferredRules = evaluations.filter((r) => r.severity === "preferred");

  const requiredMetCount = requiredRules.filter(
    (r) => r.status === "met"
  ).length;
  const unmetCount = requiredRules.filter((r) => r.status === "unmet").length;
  const missingInfoCount = requiredRules.filter(
    (r) => r.status === "missing_info"
  ).length;
  const preferredMetCount = preferredRules.filter(
    (r) => r.status === "met"
  ).length;

  const missingProfileFields = Array.from(
    new Set(
      evaluations
        .filter((r) => r.status === "missing_info")
        .map((r) => getProfileFieldLabelForRule(r.ruleKey))
    )
  );

  let status: EligibilityEvaluation["status"] = "eligible";
  if (unmetCount > 0) {
    status = "not_eligible";
  } else if (missingInfoCount > 0 || (requiredRules.length === 0 && !profile)) {
    status = "needs_more_info";
  }

  const totalRules = evaluations.length || 1;
  const weightedTotal = evaluations.reduce(
    (acc, r) => acc + (r.severity === "required" ? 2 : 1),
    0
  );
  const weightedEarned = evaluations.reduce((acc, r) => {
    const w = r.severity === "required" ? 2 : 1;
    if (r.status === "met") return acc + w;
    if (r.status === "missing_info") return acc + w * 0.35;
    return acc;
  }, 0);
  const preferenceBonus =
    profile && profile.opportunityPreferences.includes(opportunity.category)
      ? 8
      : 0;
  const baseScore =
    totalRules > 0 ? Math.round((weightedEarned / weightedTotal) * 92) : 70;
  const matchScore = Math.min(
    100,
    Math.max(
      5,
      status === "not_eligible"
        ? Math.min(48, baseScore)
        : baseScore + preferenceBonus
    )
  );

  let summaryHeadline = "";
  let plainExplanation = "";

  if (!profile) {
    status = "needs_more_info";
    summaryHeadline = "Complete your student profile to verify eligibility";
    plainExplanation = `NAYORA checks ${requiredRules.length} core requirement${
      requiredRules.length === 1 ? "" : "s"
    } deterministically against your academic record, state/location, and background.`;
  } else if (status === "eligible") {
    summaryHeadline = `Eligible — ${requiredRules.length}/${requiredRules.length} core criteria satisfied`;
    plainExplanation =
      preferredRules.length > 0
        ? `All mandatory criteria for ${opportunity.title} are satisfied based on your saved profile (${preferredMetCount}/${preferredRules.length} preferred signals also align).`
        : `All mandatory criteria for ${opportunity.title} are satisfied based on your saved profile.`;
  } else if (status === "not_eligible") {
    const failedLabels = requiredRules
      .filter((r) => r.status === "unmet")
      .map((r) => r.label)
      .join("; ");
    summaryHeadline = `Not eligible under ${unmetCount} core requirement${
      unmetCount === 1 ? "" : "s"
    }`;
    plainExplanation = `Based on NAYORA's deterministic rule check, you currently do not meet: ${failedLabels}. Inspect the rule breakdown below for exact criteria.`;
  } else {
    summaryHeadline = `Needs ${missingInfoCount} more profile detail${
      missingInfoCount === 1 ? "" : "s"
    } to confirm`;
    plainExplanation = `No disqualifying criteria were triggered, but ${missingProfileFields.join(
      ", "
    )} ${
      missingProfileFields.length === 1 ? "is" : "are"
    } missing from your profile. Complete those details to confirm eligibility.`;
  }

  return {
    opportunityId: opportunity.id,
    status,
    summaryHeadline,
    plainExplanation,
    requiredMetCount,
    requiredTotalCount: requiredRules.length,
    missingInfoCount,
    unmetCount,
    preferredMetCount,
    preferredTotalCount: preferredRules.length,
    matchScore,
    rules: evaluations,
    missingProfileFields,
  };
}

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CityTier,
  EducationLevel,
  GpaScale,
  OpportunityCategory,
  StudentProfile,
} from "@/types";
import {
  CATEGORY_LABELS,
  EDUCATION_LEVEL_LABELS,
  normalizeGpaToPercent,
} from "@/lib/eligibility";
import {
  CITY_TIER_LABELS,
  INDIAN_STATES_AND_UTS,
  formatInr,
} from "@/lib/india-data";
import { useSession } from "./SessionProvider";

const SUGGESTED_SKILLS = [
  "Python",
  "TypeScript",
  "JavaScript",
  "React",
  "SQL",
  "Data Analysis",
  "Machine Learning",
  "CAD / Workshop Tools",
  "Design",
  "Technical Writing",
  "Communication",
  "Research Methods",
];

const SUGGESTED_INTERESTS = [
  "Artificial Intelligence",
  "Civic Technology",
  "Climate Systems",
  "Open Source",
  "Renewable Energy",
  "Education",
  "Healthcare",
  "Rural Innovation",
  "FinTech Access",
  "Manufacturing & EV",
];

const YEAR_OPTIONS = [
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
  "ITI Trade Year",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "Final Year",
  "Master's",
  "PhD",
  "Graduated",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type TriState = "yes" | "no" | "unset";

function toTriState(val: boolean | null | undefined): TriState {
  if (val === true) return "yes";
  if (val === false) return "no";
  return "unset";
}

function fromTriState(val: TriState): boolean | null {
  if (val === "yes") return true;
  if (val === "no") return false;
  return null;
}

export function StudentProfileForm({
  mode,
  initialProfile,
}: {
  mode: "wizard" | "editor";
  initialProfile: StudentProfile | null;
}) {
  const router = useRouter();
  const { user, refreshSession } = useSession();

  const needsAccountRegistration = mode === "wizard" && !user;

  const [step, setStep] = useState(1);
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [confirmAccountPassword, setConfirmAccountPassword] = useState("");

  const [fullName, setFullName] = useState(
    initialProfile?.fullName || user?.displayName || ""
  );
  const [phone, setPhone] = useState(
    initialProfile?.phone || user?.phone || ""
  );
  const [educationLevel, setEducationLevel] = useState<EducationLevel | "">(
    initialProfile?.educationLevel || ""
  );
  const [institution, setInstitution] = useState(
    initialProfile?.institution || ""
  );
  const [fieldOfStudy, setFieldOfStudy] = useState(
    initialProfile?.fieldOfStudy || ""
  );
  const [yearOfStudy, setYearOfStudy] = useState(
    initialProfile?.yearOfStudy || ""
  );
  const [graduationYear, setGraduationYear] = useState(
    initialProfile?.graduationYear ? String(initialProfile.graduationYear) : ""
  );
  const [gpaRaw, setGpaRaw] = useState(
    initialProfile?.gpaRaw !== null && initialProfile?.gpaRaw !== undefined
      ? String(initialProfile.gpaRaw)
      : ""
  );
  const [gpaScale, setGpaScale] = useState<GpaScale>(
    initialProfile?.gpaScale || "10.0"
  );

  const [age, setAge] = useState(
    initialProfile?.age !== null && initialProfile?.age !== undefined
      ? String(initialProfile.age)
      : ""
  );
  const [annualIncome, setAnnualIncome] = useState(
    initialProfile?.annualFamilyIncomeInr !== null &&
      initialProfile?.annualFamilyIncomeInr !== undefined
      ? String(initialProfile.annualFamilyIncomeInr)
      : ""
  );

  const [country, setCountry] = useState(initialProfile?.country || "India");
  const [stateRegion, setStateRegion] = useState(
    initialProfile?.stateRegion || ""
  );
  const [district, setDistrict] = useState(initialProfile?.district || "");
  const [city, setCity] = useState(initialProfile?.city || "");
  const [cityTier, setCityTier] = useState<CityTier | "">(
    initialProfile?.cityTier || ""
  );
  const [citizenship, setCitizenship] = useState(
    initialProfile?.citizenship || "India"
  );

  const [firstGen, setFirstGen] = useState<TriState>(
    toTriState(initialProfile?.firstGeneration)
  );
  const [financialNeed, setFinancialNeed] = useState<TriState>(
    toTriState(initialProfile?.financialNeedEligible)
  );
  const [underrepStem, setUnderrepStem] = useState<TriState>(
    toTriState(initialProfile?.underrepresentedStem)
  );
  const [remoteOnly, setRemoteOnly] = useState(
    initialProfile?.remoteOnly || false
  );

  const [skills, setSkills] = useState<string[]>(initialProfile?.skills || []);
  const [skillInput, setSkillInput] = useState("");
  const [interests, setInterests] = useState<string[]>(
    initialProfile?.interests || []
  );
  const [interestInput, setInterestInput] = useState("");
  const [preferences, setPreferences] = useState<OpportunityCategory[]>(
    initialProfile?.opportunityPreferences || ["scholarship", "internship"]
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completedProfile, setCompletedProfile] =
    useState<StudentProfile | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState("");

  const numericGpa =
    gpaRaw.trim() !== "" && !Number.isNaN(Number(gpaRaw))
      ? Number(gpaRaw)
      : null;
  const normalizedPreview = normalizeGpaToPercent(numericGpa, gpaScale);

  const numericIncome =
    annualIncome.trim() !== "" && !Number.isNaN(Number(annualIncome))
      ? Number(annualIncome)
      : null;

  const validateStep1 = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (needsAccountRegistration) {
      if (!accountEmail.trim() || !EMAIL_RE.test(accountEmail.trim())) {
        next.accountEmail = "Enter a valid email address for your account.";
      }
      if (accountPassword.length < 8) {
        next.accountPassword = "Password must be at least 8 characters long.";
      }
      if (accountPassword !== confirmAccountPassword) {
        next.confirmAccountPassword = "Passwords do not match.";
      }
    }
    if (fullName.trim().length < 2) {
      next.fullName = "Please enter your full name (at least 2 characters).";
    }
    if (!educationLevel) {
      next.educationLevel = "Select your current education pathway.";
    }
    if (!institution.trim()) {
      next.institution = "Enter your school, ITI, polytechnic, or college.";
    }
    if (!fieldOfStudy.trim()) {
      next.fieldOfStudy = "Enter your course, trade, or field of study.";
    }
    if (graduationYear.trim()) {
      const y = Number(graduationYear);
      if (Number.isNaN(y) || y < 2015 || y > 2036) {
        next.graduationYear = "Graduation year must be between 2015 and 2036.";
      }
    }
    if (gpaRaw.trim()) {
      const g = Number(gpaRaw);
      const maxVal = gpaScale === "4.0" ? 4.0 : gpaScale === "10.0" ? 10.0 : 100;
      if (Number.isNaN(g) || g < 0 || g > maxVal) {
        next.gpaRaw = `Score must be between 0 and ${maxVal} for the ${gpaScale} scale.`;
      }
    }
    return next;
  };

  const validateStep2 = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!country.trim()) {
      next.country = "Enter your country of residence or study.";
    }
    if (country.trim().toLowerCase() === "india" && !stateRegion.trim()) {
      next.stateRegion =
        "Select your State or Union Territory so state-level grants match accurately.";
    }
    if (age.trim()) {
      const a = Number(age);
      if (Number.isNaN(a) || !Number.isInteger(a) || a < 12 || a > 65) {
        next.age = "Age must be a whole number between 12 and 65.";
      }
    }
    if (annualIncome.trim()) {
      const inc = Number(annualIncome);
      if (Number.isNaN(inc) || inc < 0) {
        next.annualIncome = "Enter a valid non-negative INR annual income.";
      }
    }
    return next;
  };

  const handleNext = () => {
    setServerError("");
    if (step === 1) {
      const e = validateStep1();
      setErrors(e);
      if (Object.keys(e).length > 0) return;
      setStep(2);
    } else if (step === 2) {
      const e = validateStep2();
      setErrors(e);
      if (Object.keys(e).length > 0) return;
      setStep(3);
    }
  };

  const addTag = (
    value: string,
    list: string[],
    setter: (next: string[]) => void,
    clearInput?: () => void
  ) => {
    const cleaned = value.trim();
    if (!cleaned) return;
    if (!list.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setter([...list, cleaned]);
    }
    if (clearInput) clearInput();
  };

  const togglePreference = (cat: OpportunityCategory) => {
    setPreferences((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    setSaveSuccessMsg("");

    const allErrors = { ...validateStep1(), ...validateStep2() };
    setErrors(allErrors);
    if (Object.keys(allErrors).length > 0) {
      if (mode === "wizard") {
        if (
          allErrors.accountEmail ||
          allErrors.accountPassword ||
          allErrors.confirmAccountPassword ||
          allErrors.fullName ||
          allErrors.educationLevel ||
          allErrors.institution ||
          allErrors.fieldOfStudy ||
          allErrors.gpaRaw
        ) {
          setStep(1);
        } else {
          setStep(2);
        }
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          accountEmail: needsAccountRegistration
            ? accountEmail.trim().toLowerCase()
            : undefined,
          accountPassword: needsAccountRegistration ? accountPassword : undefined,
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          educationLevel,
          institution: institution.trim(),
          fieldOfStudy: fieldOfStudy.trim(),
          yearOfStudy: yearOfStudy.trim(),
          graduationYear: graduationYear.trim()
            ? Number(graduationYear)
            : null,
          gpaRaw: gpaRaw.trim() ? Number(gpaRaw) : null,
          gpaScale,
          age: age.trim() ? Number(age) : null,
          annualFamilyIncomeInr: annualIncome.trim()
            ? Number(annualIncome)
            : null,
          country: country.trim(),
          stateRegion: stateRegion.trim(),
          district: district.trim(),
          city: city.trim(),
          cityTier,
          citizenship: citizenship.trim() || country.trim(),
          interests,
          skills,
          opportunityPreferences: preferences,
          firstGeneration: fromTriState(firstGen),
          financialNeedEligible: fromTriState(financialNeed),
          underrepresentedStem: fromTriState(underrepStem),
          remoteOnly,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        profile?: StudentProfile;
      };

      if (!res.ok || !data.profile) {
        setServerError(data.error || "Could not save your student profile.");
        return;
      }

      await refreshSession();
      router.refresh();

      if (mode === "wizard") {
        setCompletedProfile(data.profile);
      } else {
        setSaveSuccessMsg(
          "Profile updated and saved. Deterministic eligibility evaluations across NAYORA are now refreshed."
        );
      }
    } catch {
      setServerError("Network error while saving profile. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === "wizard" && completedProfile) {
    return (
      <div className="nayora-panel rounded-2xl p-8 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold text-[var(--ny-text)] sm:text-3xl">
          Your NAYORA Student Profile is Active
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[var(--ny-text-secondary)]">
          Saved for{" "}
          <span className="font-semibold text-[var(--ny-text)]">
            {completedProfile.fullName}
          </span>{" "}
          (
          {
            EDUCATION_LEVEL_LABELS[
              completedProfile.educationLevel as EducationLevel
            ]
          }{" "}
          · {completedProfile.fieldOfStudy} ·{" "}
          {completedProfile.stateRegion || completedProfile.country}). Every
          opportunity in the catalog is now evaluated against your profile.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--ny-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ny-accent-ink)] hover:bg-[var(--ny-accent-hover)]"
          >
            <span>Open Student Dashboard</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/opportunities?eligibility=eligible"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-5 py-2.5 text-sm font-semibold text-[var(--ny-gold-text)] hover:bg-[var(--ny-gold-soft)]"
          >
            <span>View Eligible Opportunities</span>
          </Link>
          <Link
            href="/eligibility"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--ny-border-strong)] px-5 py-2.5 text-sm font-medium text-[var(--ny-text)] hover:bg-[var(--ny-surface-alt)]"
          >
            <span>Inspect Eligibility Checker</span>
          </Link>
        </div>
      </div>
    );
  }

  const showStep1 = mode === "editor" || step === 1;
  const showStep2 = mode === "editor" || step === 2;
  const showStep3 = mode === "editor" || step === 3;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {mode === "wizard" && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {[
            { num: 1, title: "Account & Academics" },
            { num: 2, title: "State, Tier & Optional Criteria" },
            { num: 3, title: "Skills & Preferences" },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (item.num < step) setStep(item.num);
                }}
                className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                  active
                    ? "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-text)]"
                    : done
                      ? "border-[var(--ny-accent-border)] bg-[var(--ny-surface)] text-[var(--ny-accent-text)]"
                      : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-muted)]"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono-code text-xs font-semibold ${
                    active
                      ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                      : done
                        ? "bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                        : "bg-[var(--ny-surface-elevated)] text-[var(--ny-text-muted)]"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : item.num}
                </span>
                <span className="truncate text-xs font-semibold sm:text-sm">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-3.5 text-sm text-[var(--ny-danger-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-danger-text)]" />
          <span>{serverError}</span>
        </div>
      )}

      {saveSuccessMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-3.5 text-sm text-[var(--ny-accent-text)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* SECTION 1: ACCOUNT (if needed) + ACADEMICS */}
      {showStep1 && (
        <div className="nayora-panel rounded-xl p-6 sm:p-7">
          <div className="border-b border-[var(--ny-border)] pb-4">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              1. Education Pathway & Academic Standing
            </h2>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Supports School, ITI, Polytechnic Diploma, UG, PG, Doctoral, and
              Skill Development students across India.
            </p>
          </div>

          {needsAccountRegistration && (
            <div className="mt-5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-surface-alt)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                  Create Your Login Credentials
                </span>
                <Link
                  href="/auth?next=/onboarding"
                  className="text-xs font-semibold text-[var(--ny-gold-text)] hover:underline"
                >
                  Already registered? Sign In →
                </Link>
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="onb-email"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                  >
                    Email <span className="text-[var(--ny-gold-text)]">*</span>
                  </label>
                  <input
                    id="onb-email"
                    type="email"
                    value={accountEmail}
                    onChange={(e) => setAccountEmail(e.target.value)}
                    placeholder="student@college.edu"
                    className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-input)] px-3 py-2 text-sm text-[var(--ny-text)]"
                  />
                  {errors.accountEmail && (
                    <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                      {errors.accountEmail}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="onb-pass"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                  >
                    Password (8+ chars){" "}
                    <span className="text-[var(--ny-gold-text)]">*</span>
                  </label>
                  <input
                    id="onb-pass"
                    type="password"
                    value={accountPassword}
                    onChange={(e) => setAccountPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-input)] px-3 py-2 text-sm text-[var(--ny-text)]"
                  />
                  {errors.accountPassword && (
                    <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                      {errors.accountPassword}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="onb-confirm-pass"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
                  >
                    Confirm Password <span className="text-[var(--ny-gold-text)]">*</span>
                  </label>
                  <input
                    id="onb-confirm-pass"
                    type="password"
                    value={confirmAccountPassword}
                    onChange={(e) => setConfirmAccountPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="mt-1 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-input)] px-3 py-2 text-sm text-[var(--ny-text)]"
                  />
                  {errors.confirmAccountPassword && (
                    <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                      {errors.confirmAccountPassword}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fullName"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Full Name <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Priya Patil"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              />
              {errors.fullName && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="phone"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Phone Number (Optional · For Autofill)
              </label>
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., +91 9876543210"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="educationLevel"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Education Level <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <select
                id="educationLevel"
                value={educationLevel}
                onChange={(e) =>
                  setEducationLevel(e.target.value as EducationLevel | "")
                }
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              >
                <option value="">Select education pathway</option>
                {Object.entries(EDUCATION_LEVEL_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              {errors.educationLevel && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.educationLevel}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="institution"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                School / ITI / Polytechnic / College{" "}
                <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="institution"
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., Government Polytechnic Nashik"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              />
              {errors.institution && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.institution}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="fieldOfStudy"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Course, Stream or Trade{" "}
                <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="fieldOfStudy"
                type="text"
                value={fieldOfStudy}
                onChange={(e) => setFieldOfStudy(e.target.value)}
                placeholder="e.g., Computer Science, Mechanical Diploma, Electrician ITI"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              />
              {errors.fieldOfStudy && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.fieldOfStudy}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="yearOfStudy"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Current Class / Year
              </label>
              <select
                id="yearOfStudy"
                value={yearOfStudy}
                onChange={(e) => setYearOfStudy(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              >
                <option value="">Select class or year</option>
                {YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="graduationYear"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Expected Completion Year (Optional)
              </label>
              <input
                id="graduationYear"
                type="number"
                value={graduationYear}
                onChange={(e) => setGraduationYear(e.target.value)}
                placeholder="e.g., 2028"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
              />
              {errors.graduationYear && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.graduationYear}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
                Academic Score / Marks (Optional — leave blank if awaiting
                results)
              </label>
              <div className="mt-1.5 grid gap-3 sm:grid-cols-3">
                <input
                  id="gpaRaw"
                  type="number"
                  step="0.01"
                  value={gpaRaw}
                  onChange={(e) => setGpaRaw(e.target.value)}
                  placeholder={
                    gpaScale === "4.0"
                      ? "e.g., 3.4"
                      : gpaScale === "10.0"
                        ? "e.g., 8.4"
                        : "e.g., 78"
                  }
                  className="rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] placeholder-[var(--ny-text-muted)] focus:border-[var(--ny-accent-border)] focus:outline-none"
                />
                <select
                  aria-label="Grading scale"
                  value={gpaScale}
                  onChange={(e) => setGpaScale(e.target.value as GpaScale)}
                  className="rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)] focus:border-[var(--ny-accent-border)] focus:outline-none"
                >
                  <option value="10.0">10.0 CGPA Scale</option>
                  <option value="100">Percentage (0–100%)</option>
                  <option value="4.0">4.0 GPA Scale</option>
                </select>
                <div className="flex items-center rounded-md border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-xs text-[var(--ny-text-muted)]">
                  {normalizedPreview !== null ? (
                    <span>
                      Normalized:{" "}
                      <strong className="font-mono-code text-[var(--ny-accent-text)]">
                        {normalizedPreview}%
                      </strong>
                    </span>
                  ) : (
                    <span>Score-gated rules will show “Needs More Info”</span>
                  )}
                </div>
              </div>
              {errors.gpaRaw && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">{errors.gpaRaw}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: INDIA-FIRST LOCATION & OPTIONAL ACCESS FIELDS */}
      {showStep2 && (
        <div className="nayora-panel rounded-xl p-6 sm:p-7">
          <div className="border-b border-[var(--ny-border)] pb-4">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              2. Location, State & Optional Eligibility Context
            </h2>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Helps match state-domicile grants, district programs, and remote
              roles across Tier 1/2/3 cities and rural India.
            </p>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="country"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Country <span className="text-[var(--ny-gold-text)]">*</span>
              </label>
              <input
                id="country"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="India"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              />
              {errors.country && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">{errors.country}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="stateRegion"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                State / Union Territory{" "}
                {country.trim().toLowerCase() === "india" && (
                  <span className="text-[var(--ny-gold-text)]">*</span>
                )}
              </label>
              <select
                id="stateRegion"
                value={stateRegion}
                onChange={(e) => setStateRegion(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              >
                <option value="">Select State or Union Territory</option>
                {INDIAN_STATES_AND_UTS.filter((s) => s !== "Pan-India").map(
                  (st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  )
                )}
              </select>
              {errors.stateRegion && (
                <p className="mt-1.5 text-xs text-[var(--ny-danger-text)]">
                  {errors.stateRegion}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="district"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                District (Optional)
              </label>
              <input
                id="district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g., Pune, Sitapur, Nashik"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              />
            </div>

            <div>
              <label
                htmlFor="city"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                City / Town / Village (Optional)
              </label>
              <input
                id="city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Satara, Kota, Kochi"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              />
            </div>

            <div>
              <label
                htmlFor="cityTier"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Location Setting (Optional)
              </label>
              <select
                id="cityTier"
                value={cityTier}
                onChange={(e) => setCityTier(e.target.value as CityTier | "")}
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              >
                <option value="">Prefer not to specify</option>
                {Object.entries(CITY_TIER_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="citizenship"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Citizenship (Optional)
              </label>
              <input
                id="citizenship"
                type="text"
                value={citizenship}
                onChange={(e) => setCitizenship(e.target.value)}
                placeholder="Defaults to India"
                className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--ny-text)]"
              />
            </div>
          </div>

          {/* Strictly Optional Sensitive / Rule-Specific Fields */}
          <div className="mt-6 space-y-4 border-t border-[var(--ny-border)] pt-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-gold-text)]">
                Optional Eligibility Details (Leave Blank Anytime)
              </p>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                NAYORA never forces sensitive personal disclosures. Provide
                these only if you want automatic checks for age-capped,
                income-capped, or equity-based scholarships.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="age"
                  className="block text-xs font-semibold text-[var(--ny-text-secondary)]"
                >
                  Age in Years (Optional — used for apprenticeship/youth age rules)
                </label>
                <input
                  id="age"
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="e.g., 20"
                  className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-sm text-[var(--ny-text)]"
                />
                {errors.age && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">{errors.age}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="annualIncome"
                  className="block text-xs font-semibold text-[var(--ny-text-secondary)]"
                >
                  Approx. Annual Family Income in INR (Optional)
                </label>
                <input
                  id="annualIncome"
                  type="number"
                  step="10000"
                  value={annualIncome}
                  onChange={(e) => setAnnualIncome(e.target.value)}
                  placeholder="e.g., 450000 (for ₹4,50,000)"
                  className="mt-1.5 w-full rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-sm text-[var(--ny-text)]"
                />
                {numericIncome !== null && numericIncome > 0 && (
                  <p className="mt-1 font-mono-code text-[11px] text-[var(--ny-accent-text)]">
                    Formatted: {formatInr(numericIncome)} / year
                  </p>
                )}
                {errors.annualIncome && (
                  <p className="mt-1 text-xs text-[var(--ny-danger-text)]">
                    {errors.annualIncome}
                  </p>
                )}
              </div>
            </div>

            {[
              {
                label: "First-Generation College Student (Optional)",
                hint: "Neither parent/guardian completed a university graduation degree",
                value: firstGen,
                setter: setFirstGen,
              },
              {
                label: "Financial Need / Fee-Waiver Eligible (Optional)",
                hint: "Qualifies for institutional or state need-based scholarship support",
                value: financialNeed,
                setter: setFinancialNeed,
              },
              {
                label: "Underrepresented Background in STEM (Optional)",
                hint: "Applies to scholarships widening technical & research access",
                value: underrepStem,
                setter: setUnderrepStem,
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="text-sm font-medium text-[var(--ny-text)]">
                    {row.label}
                  </div>
                  <div className="text-xs text-[var(--ny-text-muted)]">{row.hint}</div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {(
                    [
                      { k: "yes", text: "Yes" },
                      { k: "no", text: "No" },
                      { k: "unset", text: "Skip" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.k}
                      type="button"
                      onClick={() => row.setter(opt.k)}
                      className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                        row.value === opt.k
                          ? opt.k === "yes"
                            ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                            : opt.k === "no"
                              ? "bg-[var(--ny-surface)] text-[var(--ny-text)] border border-[var(--ny-border-strong)]"
                              : "bg-[var(--ny-surface-elevated)] text-[var(--ny-text)]"
                          : "border border-[var(--ny-border)] bg-transparent text-[var(--ny-text-muted)] hover:bg-[var(--ny-surface-alt)]"
                      }`}
                    >
                      {opt.text}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-3.5">
              <div>
                <div className="text-sm font-medium text-[var(--ny-text)]">
                  Remote-Only Opportunity Preference
                </div>
                <div className="text-xs text-[var(--ny-text-muted)]">
                  Enable if you prefer virtual / work-from-home opportunities
                </div>
              </div>
              <input
                type="checkbox"
                checked={remoteOnly}
                onChange={(e) => setRemoteOnly(e.target.checked)}
                className="h-4 w-4 accent-[var(--ny-accent)]"
              />
            </label>
          </div>
        </div>
      )}

      {/* SECTION 3: SKILLS, INTERESTS & PREFERENCES */}
      {showStep3 && (
        <div className="nayora-panel rounded-xl p-6 sm:p-7">
          <div className="border-b border-[var(--ny-border)] pb-4">
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              3. Skills, Interests & Opportunity Preferences
            </h2>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Helps match technical internships, trade apprenticeships,
              fellowships, and tailored Copilot guidance.
            </p>
          </div>

          <div className="mt-5 space-y-6">
            <div>
              <label
                htmlFor="skillInput"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Skills & Practical Strengths
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="skillInput"
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag(skillInput, skills, setSkills, () =>
                        setSkillInput("")
                      );
                    }
                  }}
                  placeholder="Add a skill (e.g., Python, SQL, CAD, Design)"
                  className="flex-1 rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-sm text-[var(--ny-text)]"
                />
                <button
                  type="button"
                  onClick={() =>
                    addTag(skillInput, skills, setSkills, () =>
                      setSkillInput("")
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-accent-text)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
              {skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ny-accent-text)]"
                    >
                      {s}
                      <button
                        type="button"
                        onClick={() =>
                          setSkills(skills.filter((item) => item !== s))
                        }
                        aria-label={`Remove ${s}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {SUGGESTED_SKILLS.filter(
                  (s) =>
                    !skills.some((ex) => ex.toLowerCase() === s.toLowerCase())
                ).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => addTag(s, skills, setSkills)}
                    className="rounded border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-2 py-1 text-[11px] text-[var(--ny-text-muted)] hover:border-[var(--ny-border-strong)] hover:text-[var(--ny-text)]"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="interestInput"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]"
              >
                Domain & Impact Interests
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="interestInput"
                  type="text"
                  value={interestInput}
                  onChange={(e) => setInterestInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag(interestInput, interests, setInterests, () =>
                        setInterestInput("")
                      );
                    }
                  }}
                  placeholder="Add an interest (e.g., Rural Innovation, Civic Technology)"
                  className="flex-1 rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] px-3.5 py-2 text-sm text-[var(--ny-text)]"
                />
                <button
                  type="button"
                  onClick={() =>
                    addTag(interestInput, interests, setInterests, () =>
                      setInterestInput("")
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-gold-text)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
              {interests.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {interests.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ny-gold-text)]"
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() =>
                          setInterests(interests.filter((x) => x !== item))
                        }
                        aria-label={`Remove ${item}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {SUGGESTED_INTERESTS.filter(
                  (item) =>
                    !interests.some(
                      (ex) => ex.toLowerCase() === item.toLowerCase()
                    )
                ).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => addTag(item, interests, setInterests)}
                    className="rounded border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-2 py-1 text-[11px] text-[var(--ny-text-muted)] hover:border-[var(--ny-border-strong)] hover:text-[var(--ny-text)]"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
                Preferred Opportunity Categories
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {(Object.keys(CATEGORY_LABELS) as OpportunityCategory[]).map(
                  (cat) => {
                    const checked = preferences.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => togglePreference(cat)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                          checked
                            ? "border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-text)]"
                            : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text-muted)] hover:border-[var(--ny-border-strong)]"
                        }`}
                      >
                        <span>{CATEGORY_LABELS[cat]}</span>
                        {checked && (
                          <Check className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                        )}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Navigation & Submit Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {mode === "wizard" && step > 1 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-4 py-2.5 text-sm font-medium text-[var(--ny-text)] hover:bg-[var(--ny-surface-elevated)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        ) : (
          <div />
        )}

        {mode === "wizard" && step < 3 ? (
          <button
            key="wizard-continue"
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--ny-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ny-accent-ink)] hover:bg-[var(--ny-accent-hover)]"
          >
            <span>Continue</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            key="wizard-submit"
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--ny-accent)] px-6 py-2.5 text-sm font-semibold text-[var(--ny-accent-ink)] transition-colors hover:bg-[var(--ny-accent-hover)] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving Profile...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>
                  {mode === "wizard"
                    ? "Save Profile & Check My Matches"
                    : "Save Profile Changes"}
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}

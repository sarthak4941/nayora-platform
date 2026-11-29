import type {
  CityTier,
  FinancialBenefitType,
  Opportunity,
  OpportunityLifecycleStatus,
} from "../types/index.ts";

export const INDIAN_STATES_AND_UTS: string[] = [
  "Pan-India",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Delhi (NCT)",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu & Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Chandigarh",
  "Andaman & Nicobar Islands",
  "Dadra & Nagar Haveli and Daman & Diu",
  "Lakshadweep",
];

export const CITY_TIER_LABELS: Record<CityTier, string> = {
  tier_1: "Tier 1 Metro (Delhi NCR, Mumbai, Bengaluru, Chennai, Hyderabad, Kolkata, Pune)",
  tier_2: "Tier 2 City (Jaipur, Indore, Lucknow, Kochi, Nagpur, Bhopal, Patna, etc.)",
  tier_3_town: "Tier 3 City / District Town",
  rural: "Rural Area / Village / Block",
};

export const FINANCIAL_BENEFIT_LABELS: Record<FinancialBenefitType, string> = {
  tuition_grant: "Tuition & Fee Grant",
  monthly_stipend: "Monthly Stipend / Paid Role",
  micro_grant_prize: "Micro-Grant / Prize Award",
  free_training: "Tuition-Free Cohort / Mentorship",
};

export const LIFECYCLE_STATUS_LABELS: Record<
  OpportunityLifecycleStatus,
  string
> = {
  open: "Open for Applications",
  closing_soon: "Closing Soon (14 Days or Less)",
  rolling: "Rolling / Ongoing Intake",
  expired: "Deadline Closed",
};

export const COURSE_FILTER_OPTIONS = [
  "Engineering & Technology",
  "Computer Science & IT",
  "ITI / Trade & Vocational",
  "Diploma / Polytechnic",
  "Science & Mathematics",
  "Design & Accessibility",
  "Commerce, Finance & Economics",
  "Arts, Humanities & Public Policy",
  "All Disciplines",
];

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getOpportunityLifecycleStatus(
  opp: Pick<Opportunity, "deadline" | "deadlineType">,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): OpportunityLifecycleStatus {
  if (opp.deadlineType === "rolling" || opp.deadline === "rolling") {
    return "rolling";
  }
  const target = new Date(opp.deadline + "T00:00:00Z").getTime();
  const ref = new Date(referenceDateIso + "T00:00:00Z").getTime();
  const diffDays = Math.ceil((target - ref) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return "expired";
  if (diffDays <= 14) return "closing_soon";
  return "open";
}

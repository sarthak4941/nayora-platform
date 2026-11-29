export type OpportunityCategory =
  | "scholarship"
  | "internship"
  | "fellowship"
  | "competition"
  | "government_scheme"
  | "mentorship"
  | "skill_development";

export type EducationLevel =
  | "school"
  | "iti"
  | "diploma_polytechnic"
  | "undergraduate"
  | "postgraduate"
  | "doctoral"
  | "skill_program"
  | "recent_graduate";

export type GpaScale = "4.0" | "10.0" | "100";

export type LocationMode = "remote" | "hybrid" | "onsite";

export type CityTier = "tier_1" | "tier_2" | "tier_3_town" | "rural";

export type FinancialBenefitType =
  | "tuition_grant"
  | "monthly_stipend"
  | "micro_grant_prize"
  | "free_training";

export type OpportunityLifecycleStatus =
  | "open"
  | "closing_soon"
  | "rolling"
  | "expired";

export type RuleOperator =
  | "in"
  | "gte"
  | "lte"
  | "equals"
  | "contains_any"
  | "boolean_true";

export type RuleSeverity = "required" | "preferred";

export type RuleEvaluationStatus = "met" | "unmet" | "missing_info";

export type EligibilityVerdict =
  | "eligible"
  | "not_eligible"
  | "needs_more_info";

export type ApplicationStatus =
  | "saved"
  | "preparing"
  | "ready_to_apply"
  | "submitted"
  | "in_review"
  | "shortlisted"
  | "selected"
  | "interview"
  | "accepted"
  | "rejected"
  | "withdrawn";

export type ApplicationPriority = "high" | "medium" | "low";

export type TaskCategory =
  | "document"
  | "essay"
  | "reference"
  | "verification"
  | "submission";

export interface UserAccount {
  id: string;
  email: string;
  phone?: string | null;
  displayName: string;
  isDemo: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  role?: "student" | "admin";
  createdAt: string;
}

export interface StudentProfile {
  userId: string;
  fullName: string;
  phone?: string;
  profileConfirmedAt?: string | null;
  educationLevel: EducationLevel | "";
  institution: string;
  fieldOfStudy: string;
  yearOfStudy: string;
  graduationYear: number | null;
  gpaRaw: number | null;
  gpaScale: GpaScale;
  gpaNormalizedPercent: number | null;
  age: number | null;
  annualFamilyIncomeInr: number | null;
  country: string;
  stateRegion: string;
  district: string;
  city: string;
  cityTier: CityTier | "";
  citizenship: string;
  interests: string[];
  skills: string[];
  opportunityPreferences: OpportunityCategory[];
  firstGeneration: boolean | null;
  financialNeedEligible: boolean | null;
  underrepresentedStem: boolean | null;
  remoteOnly: boolean;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface EligibilityRule {
  id: string;
  opportunityId: string;
  ruleKey:
    | "education_level"
    | "min_gpa_percent"
    | "max_income_inr"
    | "age_range"
    | "country_or_citizenship"
    | "state_domicile"
    | "field_of_study"
    | "year_of_study"
    | "first_generation"
    | "financial_need"
    | "underrepresented_stem"
    | "skills_any"
    | "interests_any"
    | "location_mode";
  label: string;
  operator: RuleOperator;
  expectedValues: string[] | number | boolean | { min?: number; max?: number };
  severity: RuleSeverity;
  explanation: string;
  sortOrder: number;
}

export interface TerminologyItem {
  term: string;
  plainMeaning: string;
}

export interface Opportunity {
  id: string;
  slug: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  summary: string;
  description: string;
  whoCanApply: string;
  eligibilitySummary: string;
  educationRequirementText: string;
  academicCriteriaText: string;
  ageCriteriaText: string;
  incomeCriteriaText: string;
  locationRestrictionsText: string;
  benefits: string[];
  financialBenefitType: FinancialBenefitType;
  stipendOrAmountLabel: string;
  applicationStartDate: string;
  deadline: string;
  deadlineType: "fixed" | "rolling";
  locationMode: LocationMode;
  locationLabel: string;
  eligibleRegions: string[];
  eligibleStates: string[];
  eligibleCourses: string[];
  applicationProcess: string[];
  officialUrl: string;
  sourceName: string;
  verificationStatus:
    | "demonstration_record"
    | "verified_source"
    | "unverified"
    | "expired";
  opportunityStatus?:
    | "upcoming"
    | "open"
    | "closing_soon"
    | "closed"
    | "needs_verification";
  sourceType?: "seed" | "rss_feed" | "api_feed" | "html_meta" | "admin_import";
  sourceId?: string | null;
  sourceUrl?: string;
  lastVerifiedAt: string;
  requiredDocuments: string[];
  terminologyGlossary: TerminologyItem[];
  featured: boolean;
  rules: EligibilityRule[];
  skillsRequired?: string[];
  isPaid?: boolean;
  applicationType?: "internal_nayora" | "external_portal";
  applicationQuestions?: Array<{
    id: string;
    label: string;
    placeholder: string;
    required: boolean;
    maxWords?: number;
    helperText?: string;
  }>;
  documentRequirements?: Array<{
    id: string;
    docTypeKey: string;
    label: string;
    mandatory: boolean;
    acceptedFormats: Array<"pdf" | "jpg" | "jpeg" | "png">;
    maxSizeMb: number;
    sensitiveIdentity?: boolean;
    helperText: string;
  }>;
  publishedAt?: string;
  isPublished?: boolean;
}

export interface RuleEvaluation {
  ruleId: string;
  ruleKey: EligibilityRule["ruleKey"];
  label: string;
  severity: RuleSeverity;
  status: RuleEvaluationStatus;
  studentValueLabel: string;
  expectedValueLabel: string;
  plainExplanation: string;
}

export interface EligibilityEvaluation {
  opportunityId: string;
  status: EligibilityVerdict;
  summaryHeadline: string;
  plainExplanation: string;
  requiredMetCount: number;
  requiredTotalCount: number;
  missingInfoCount: number;
  unmetCount: number;
  preferredMetCount: number;
  preferredTotalCount: number;
  matchScore: number;
  rules: RuleEvaluation[];
  missingProfileFields: string[];
}

export interface SavedOpportunityItem {
  id: string;
  userId: string;
  opportunityId: string;
  notes: string;
  createdAt: string;
  opportunity: Opportunity;
}

export interface ApplicationTask {
  id: string;
  applicationId: string;
  userId: string;
  title: string;
  category: TaskCategory;
  isCompleted: boolean;
  dueDate: string | null;
  sortOrder: number;
  linkedDocumentId?: string | null;
  createdAt: string;
}

export interface ApplicantSnapshot {
  fullName: string;
  email: string;
  phone: string;
  educationLevel: EducationLevel | "";
  institution: string;
  fieldOfStudy: string;
  yearOfStudy: string;
  city: string;
  stateRegion: string;
}

export interface DocumentExtractedFields {
  fullName?: string;
  institution?: string;
  scoreOrPercent?: string;
  annualIncomeInr?: number | null;
  stateRegion?: string;
  certificateNumber?: string;
  issueDate?: string;
  expiryDate?: string;
  extractionMethod: "pdf_text" | "gemini_vision" | "filename_metadata";
  confidenceNote: string;
}

export interface ApplicationDocumentRecord {
  id: string;
  userId: string;
  applicationId: string | null;
  opportunityId: string | null;
  docTypeKey: string;
  label: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  consentGiven: boolean;
  verificationStatus?: "pending_confirmation" | "confirmed" | "rejected";
  expiryDate?: string | null;
  extractedFields?: DocumentExtractedFields | null;
  confirmedFields?: DocumentExtractedFields | null;
  confirmedAt?: string | null;
  providerScope?: string;
  storageProvider?: "local_encrypted" | "db_encrypted" | "vercel_blob_encrypted";
  checksumSha256?: string;
  signedUrl?: string;
  createdAt: string;
}

export type DocumentMatchStatus =
  | "available"
  | "missing"
  | "expired"
  | "needs_verification";

export interface DocumentMatchItem {
  requirementId: string;
  docTypeKey: string;
  label: string;
  mandatory: boolean;
  helperText: string;
  status: DocumentMatchStatus;
  reason: string;
  matchedDocument?: ApplicationDocumentRecord | null;
  acceptedFormats: Array<"pdf" | "jpg" | "jpeg" | "png">;
  maxSizeMb: number;
}

export interface DocumentMatchReport {
  opportunityId: string;
  availableCount: number;
  missingCount: number;
  expiredCount: number;
  needsVerificationCount: number;
  items: DocumentMatchItem[];
}

export interface OpportunitySourceRecord {
  id: string;
  name: string;
  providerType: string;
  baseUrl: string;
  feedUrl: string;
  accessMode: "rss" | "json_feed" | "html_meta" | "manual_review";
  enabled: boolean;
  syncIntervalHours: number;
  lastSyncedAt: string | null;
  lastStatus: string;
  lastError: string;
  createdAt: string;
}

export interface OpportunityCandidateRecord {
  id: string;
  sourceId: string | null;
  externalKey: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  summary: string;
  description: string;
  whoCanApply: string;
  eligibilitySummary: string;
  benefits: string[];
  stipendOrAmountLabel: string;
  applicationStartDate: string;
  deadline: string;
  deadlineType: "fixed" | "rolling";
  locationMode: LocationMode;
  locationLabel: string;
  officialUrl: string;
  sourceUrl: string;
  requiredDocuments: string[];
  verificationStatus: "pending_review" | "source_verified" | "rejected" | "published";
  sourceHttpStatus: number | null;
  reviewerNotes: string;
  publishedOpportunityId: string | null;
  discoveredAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export interface OpportunityIngestionLogRecord {
  id: string;
  sourceId: string | null;
  sourceName?: string;
  triggerType: "cron" | "manual_admin" | "import";
  startedAt: string;
  finishedAt: string;
  status: "success" | "partial" | "failed" | "skipped_manual_source";
  discoveredCount: number;
  newCandidatesCount: number;
  updatedCount: number;
  duplicateCount: number;
  expiredCount: number;
  errorMessage: string;
}

export interface OpportunityReportRecord {
  id: string;
  opportunityId: string;
  opportunityTitle?: string;
  userId: string | null;
  reason: string;
  details: string;
  status: "open" | "resolved" | "dismissed";
  resolutionNotes: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface NotificationDeliveryRecord {
  id: string;
  userId: string;
  notificationId: string;
  channel: "in_app" | "email";
  status: "delivered" | "skipped_no_provider" | "failed";
  detail: string;
  createdAt: string;
}

export interface ApplicationTimelineEvent {
  id: string;
  applicationId: string;
  userId: string;
  eventType: string;
  description: string;
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  userId: string;
  opportunityId: string;
  status: ApplicationStatus;
  priority: ApplicationPriority;
  targetSubmissionDate: string | null;
  submittedAt: string | null;
  outcomeNotes: string;
  personalNotes: string;
  draftStatement: string;
  referenceId?: string | null;
  applicantSnapshot?: ApplicantSnapshot | null;
  answers?: Record<string, string>;
  consentConfirmed?: boolean;
  submittedType?: "internal_nayora" | "external_portal" | null;
  externalOpenedAt?: string | null;
  updatedAt: string;
  createdAt: string;
  opportunity: Opportunity;
  tasks: ApplicationTask[];
  documents?: ApplicationDocumentRecord[];
  timeline?: ApplicationTimelineEvent[];
}

export interface CopilotMessageRecord {
  id: string;
  userId: string;
  opportunityId: string | null;
  prompt: string;
  response: string;
  mode: "live_gemini" | "live_openai" | "demo_simulated";
  actionType: string;
  createdAt: string;
}

export interface UserPreferences {
  userId: string;
  theme: "dark" | "light" | "cream";
  language: "en" | "hi";
  deadlineReminderDays: number;
  emailNotificationsEnabled: boolean;
  inAppRemindersEnabled: boolean;
  updatedAt: string;
}

export interface InAppNotification {
  id: string;
  type:
    | "new_opportunity"
    | "deadline_soon"
    | "missing_profile"
    | "missing_document"
    | "expiring_document"
    | "application_update";
  title: string;
  message: string;
  href: string;
  severity: "info" | "warning" | "success";
  createdAt: string;
}

export interface RecentlyViewedItem {
  opportunityId: string;
  viewedAt: string;
  opportunity: Opportunity;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  category: string | null;
  createdAt: string;
}

export interface UserFeedbackRecord {
  id: string;
  userId: string | null;
  rating: number;
  category: string;
  message: string;
  pagePath: string;
  createdAt: string;
}

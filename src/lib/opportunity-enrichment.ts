export type ApplicationDeliveryType = "internal_nayora" | "external_portal";

export interface OpportunityQuestionItem {
  id: string;
  label: string;
  placeholder: string;
  required: boolean;
  maxWords?: number;
  helperText?: string;
}

export interface OpportunityDocumentRequirement {
  id: string;
  docTypeKey: string;
  label: string;
  mandatory: boolean;
  acceptedFormats: Array<"pdf" | "jpg" | "jpeg" | "png">;
  maxSizeMb: number;
  sensitiveIdentity?: boolean;
  helperText: string;
}

export interface OpportunityEnrichment {
  skillsRequired: string[];
  isPaid: boolean;
  applicationType: ApplicationDeliveryType;
  applicationQuestions: OpportunityQuestionItem[];
  documentRequirements: OpportunityDocumentRequirement[];
  publishedAt: string;
}

const SPECIFIC_ENRICHMENTS: Record<string, Partial<OpportunityEnrichment>> = {
  "opp-meritbridge-stem-2027": {
    skillsRequired: ["Mathematics", "Scientific Writing", "STEM Problem Solving"],
    isPaid: true,
    applicationType: "external_portal",
    publishedAt: "2026-11-18",
    applicationQuestions: [
      {
        id: "q_stem_goal",
        label:
          "How will this scholarship reduce financial barriers in your degree and what STEM problem do you want to work on?",
        placeholder:
          "Explain your course focus, academic effort so far, and how the tuition support helps your family...",
        required: true,
        maxWords: 220,
      },
      {
        id: "q_project_highlight",
        label: "Describe one science, coding, or engineering project or lab activity you completed.",
        placeholder: "Share what you built or studied, even as a small college/school project...",
        required: false,
        maxWords: 150,
      },
    ],
  },
  "opp-civicpulse-internship-2027": {
    skillsRequired: ["Python / JS", "Offline-First UI", "Data Literacy", "Civic Problem Solving"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-26",
    applicationQuestions: [
      {
        id: "q_civic_challenge",
        label:
          "Which public service challenge in your town or district could a lightweight mobile-first tool simplify?",
        placeholder:
          "Example: Bus schedule clarity, ration/scholarship status SMS alerts, or low-bandwidth grievance tracking...",
        required: true,
        maxWords: 200,
      },
      {
        id: "q_github_or_work",
        label: "Share links or descriptions of a software, data, or college project you built.",
        placeholder: "GitHub URL, portfolio link, or brief summary of what you built...",
        required: true,
        maxWords: 150,
      },
    ],
  },
  "opp-aegis-fellows-2027": {
    skillsRequired: ["Public Policy", "Community Leadership", "Research Synthesis"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-24",
    applicationQuestions: [
      {
        id: "q_community_issue",
        label:
          "Describe a local governance, climate, or student-access gap in your state and one realistic pilot you would run.",
        placeholder: "Focus on local feasibility and measurable outcomes over 12 months...",
        required: true,
        maxWords: 250,
      },
      {
        id: "q_referee",
        label: "Provide name and role of a mentor, faculty member, or community leader who can vouch for your work.",
        placeholder: "e.g., Prof. Meera Nair, HOD Computer Science, Govt. Engineering College",
        required: false,
        maxWords: 60,
      },
    ],
  },
  "opp-pragati-state-polytechnic-grant": {
    skillsRequired: ["Diploma Workshop Skills", "CAD / Technical Drawing", "Applied Science"],
    isPaid: true,
    applicationType: "external_portal",
    publishedAt: "2026-11-25",
    applicationQuestions: [
      {
        id: "q_trade_focus",
        label: "How do tools, lab materials, or tuition fees impact your polytechnic/engineering studies today?",
        placeholder: "Mention your trade/branch, lab requirements, and how this grant supports completion...",
        required: true,
        maxWords: 180,
      },
    ],
  },
  "opp-kushal-iti-apprenticeship": {
    skillsRequired: ["Electrical & Solar Safety", "ITI Workshop Bench Skills", "Preventive Maintenance"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-27",
    applicationQuestions: [
      {
        id: "q_trade_readiness",
        label: "Which ITI trade tools or field installations have you practiced in your workshop?",
        placeholder: "e.g., Single-phase wiring, multimeter testing, solar panel mounting, welding...",
        required: true,
        maxWords: 150,
      },
      {
        id: "q_preferred_hub",
        label: "List your preferred industrial cluster/city for apprenticeship placement.",
        placeholder: "e.g., Pune Chakan, Nashik MIDC, Hosur, or Surat...",
        required: true,
        maxWords: 50,
      },
    ],
  },
  "opp-vidyasetu-school-grant": {
    skillsRequired: ["Class 10–12 Academics", "Exam Readiness", "Digital Literacy"],
    isPaid: true,
    applicationType: "external_portal",
    publishedAt: "2026-11-23",
    applicationQuestions: [
      {
        id: "q_school_goal",
        label: "Which stream or post-school pathway (Diploma, ITI, Degree, Nursing) are you preparing for next?",
        placeholder: "Write a short paragraph on your subjects and post-Class 12 goals...",
        required: true,
        maxWords: 160,
      },
    ],
  },
  "opp-bhashalearn-cohort": {
    skillsRequired: ["Multilingual UI", "Web Accessibility", "Mobile Design", "Vernacular Copy"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-28",
    applicationQuestions: [
      {
        id: "q_language_ux",
        label:
          "How would you make a mobile learning screen easier to understand for first-time learners in your mother tongue?",
        placeholder: "Mention icon clarity, voice prompts, or script readability ideas...",
        required: true,
        maxWords: 180,
      },
    ],
  },
  "opp-nirmal-accessibility-challenge": {
    skillsRequired: ["WCAG Accessibility", "Assistive Hardware", "Low-Cost Prototyping"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-22",
    applicationQuestions: [
      {
        id: "q_prototype_pitch",
        label: "Summarize your assistive accessibility prototype and who tested or inspired it.",
        placeholder: "Describe the disability/access challenge, design, and low-cost sustainability...",
        required: true,
        maxWords: 220,
      },
    ],
  },
  "opp-catalyst-firstgen-mentorship": {
    skillsRequired: ["Career Communication", "Portfolio Hygiene", "Interview Prep"],
    isPaid: false,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-21",
    applicationQuestions: [
      {
        id: "q_mentorship_goal",
        label: "What two specific outcomes do you want from a 12-week 1-on-1 mentor match?",
        placeholder: "e.g., First internship resume review, SOP feedback, mock interviews in English/Hindi...",
        required: true,
        maxWords: 160,
      },
    ],
  },
  "opp-janashiksha-state-stipend-demo": {
    skillsRequired: ["Vocational Certification", "MSME Readiness", "Technical Basics"],
    isPaid: true,
    applicationType: "external_portal",
    publishedAt: "2026-11-28",
    applicationQuestions: [
      {
        id: "q_scheme_block",
        label: "Confirm your State, District, and whether you already receive any overlapping state maintenance grant.",
        placeholder: "State / District and current scholarship status (None / Post-Matric / Other)...",
        required: true,
        maxWords: 120,
      },
    ],
  },
  "opp-rural-stem-disha-scheme-demo": {
    skillsRequired: ["Applied STEM", "Quantitative Analysis", "Rural Innovation"],
    isPaid: true,
    applicationType: "internal_nayora",
    publishedAt: "2026-11-27",
    applicationQuestions: [
      {
        id: "q_rural_context",
        label: "Describe your college/polytechnic district context and what equipment or data support unlocks your STEM study.",
        placeholder: "e.g., Commute distance, hostel fees, lab laptop access, or course project goals...",
        required: true,
        maxWords: 200,
      },
    ],
  },
  "opp-yuva-udyam-scheme-demo": {
    skillsRequired: ["Local Entrepreneurship", "Service Delivery", "Financial Literacy"],
    isPaid: true,
    applicationType: "external_portal",
    publishedAt: "2026-11-26",
    applicationQuestions: [
      {
        id: "q_enterprise_plan",
        label: "Outline the local product, workshop, or digital service you plan to pilot under this demonstration scheme.",
        placeholder: "What problem does it solve locally, and how will ₹50,000 seed equipment be utilized?",
        required: true,
        maxWords: 200,
      },
    ],
  },
};

function inferDefaultSkills(category: string, eligibleCourses: string[]): string[] {
  const courseSeed = eligibleCourses
    .filter((c) => c !== "All Disciplines")
    .slice(0, 2);

  switch (category) {
    case "internship":
      return [...courseSeed, "Git / Portfolio", "Structured Problem Solving"];
    case "fellowship":
      return [...courseSeed, "Policy & Field Research", "Written Communication"];
    case "competition":
      return [...courseSeed, "Rapid Prototyping", "Pitch Deck & Demo"];
    case "government_scheme":
      return [...courseSeed, "Document Verification", "Scheme Compliance"];
    case "mentorship":
      return ["Career Planning", "Mock Interviews", "Communication Clarity"];
    case "skill_development":
      return [...courseSeed, "Hands-on Labs", "Project Documentation"];
    default:
      return [...courseSeed, "Academic Consistency", "Personal Statement"];
  }
}

function buildDocumentRequirements(
  oppId: string,
  requiredDocuments: string[]
): OpportunityDocumentRequirement[] {
  if (!requiredDocuments || requiredDocuments.length === 0) {
    return [
      {
        id: `${oppId}-doc-1`,
        docTypeKey: "academic_transcript",
        label: "Latest Academic Marksheet / Transcript",
        mandatory: true,
        acceptedFormats: ["pdf", "jpg", "jpeg", "png"],
        maxSizeMb: 5,
        helperText: "Clear scan or PDF of your latest semester marksheet or bonafide record.",
      },
    ];
  }

  return requiredDocuments.map((docLabel, idx) => {
    const lower = docLabel.toLowerCase();
    const isOptional =
      lower.includes("optional") ||
      lower.includes("if applicable") ||
      idx >= 3;
    const isIncome = lower.includes("income");
    const isDomicile = lower.includes("domicile") || lower.includes("residence");
    const isResume = lower.includes("resume") || lower.includes("cv") || lower.includes("portfolio");
    const isStatement =
      lower.includes("statement") ||
      lower.includes("essay") ||
      lower.includes("pitch") ||
      lower.includes("note") ||
      lower.includes("plan");

    let docTypeKey = `supporting_doc_${idx + 1}`;
    if (isIncome) docTypeKey = "income_certificate";
    else if (isDomicile) docTypeKey = "domicile_certificate";
    else if (isResume) docTypeKey = "resume_cv";
    else if (isStatement) docTypeKey = "statement_essay";
    else if (lower.includes("transcript") || lower.includes("marksheet")) {
      docTypeKey = "academic_transcript";
    } else if (lower.includes("bonafide") || lower.includes("enrollment") || lower.includes("id")) {
      docTypeKey = "bonafide_id";
    }

    return {
      id: `${oppId}-doc-${idx + 1}`,
      docTypeKey,
      label: docLabel,
      mandatory: !isOptional,
      acceptedFormats: ["pdf", "jpg", "jpeg", "png"],
      maxSizeMb: 5,
      sensitiveIdentity: isIncome || isDomicile,
      helperText: isIncome
        ? "Upload only when required by the income-slab eligibility rule. Never share sensitive bank PINs."
        : "Accepted formats: PDF, JPG, JPEG, or PNG up to 5 MB.",
    };
  });
}

export function getOpportunityEnrichment(params: {
  id: string;
  category: string;
  financialBenefitType: string;
  eligibleCourses: string[];
  requiredDocuments: string[];
  indexHint?: number;
}): OpportunityEnrichment {
  const specific = SPECIFIC_ENRICHMENTS[params.id] ?? {};
  const isPaid =
    specific.isPaid ?? params.financialBenefitType !== "free_training";
  const applicationType: ApplicationDeliveryType =
    specific.applicationType ??
    (params.category === "mentorship" || params.category === "skill_development"
      ? "internal_nayora"
      : "external_portal");

  const defaultDay = 12 + ((params.indexHint ?? 5) % 16);
  const publishedAt =
    specific.publishedAt ?? `2026-11-${String(defaultDay).padStart(2, "0")}`;

  const applicationQuestions: OpportunityQuestionItem[] =
    specific.applicationQuestions ?? [
      {
        id: "q_motivation",
        label: "Why are you applying for this opportunity and how does it align with your education goals?",
        placeholder: "Write 3–6 clear sentences connecting your course/skills and goals...",
        required: true,
        maxWords: 200,
      },
      {
        id: "q_readiness",
        label: "What relevant coursework, practical project, or personal persistence demonstrates your readiness?",
        placeholder: "Share one concrete example from college, workshop, or community work...",
        required: false,
        maxWords: 150,
      },
    ];

  return {
    skillsRequired:
      specific.skillsRequired ??
      inferDefaultSkills(params.category, params.eligibleCourses),
    isPaid,
    applicationType,
    applicationQuestions,
    documentRequirements: buildDocumentRequirements(
      params.id,
      params.requiredDocuments
    ),
    publishedAt,
  };
}

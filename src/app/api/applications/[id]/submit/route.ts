import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  confirmExternalSubmission,
  getApplicationForUser,
  submitApplicationWorkflow,
  updateApplicationWizardDraft,
} from "@/lib/repository";
import { pushUserWorkspaceToTurso } from "@/lib/turso";
import type { ApplicantSnapshot, ApplicationStatus } from "@/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_STATUSES: ApplicationStatus[] = [
  "saved",
  "preparing",
  "ready_to_apply",
  "submitted",
  "in_review",
  "shortlisted",
  "selected",
  "interview",
  "accepted",
  "rejected",
  "withdrawn",
];

function countWords(val: string): number {
  const clean = val.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const existing = getApplicationForUser(user.id, id);
  if (!existing) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    applicantSnapshot?: ApplicantSnapshot | null;
    answers?: Record<string, string>;
    consentConfirmed?: boolean;
    status?: ApplicationStatus;
  };

  if (body.status && !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json(
      { error: "Invalid application status." },
      { status: 400 }
    );
  }

  const updated = updateApplicationWizardDraft(user.id, id, {
    applicantSnapshot: body.applicantSnapshot,
    answers: body.answers,
    consentConfirmed: body.consentConfirmed,
    status: body.status,
  });

  return NextResponse.json({ ok: true, application: updated });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const existing = getApplicationForUser(user.id, id);
  if (!existing) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    action?: string;
    referenceId?: string | null;
    notes?: string;
    applicantSnapshot?: Partial<ApplicantSnapshot>;
    answers?: Record<string, string>;
    consentConfirmed?: boolean;
  };

  if (body.action === "confirm_external_submission") {
    const confirmed = confirmExternalSubmission(
      user.id,
      id,
      body.referenceId ?? null,
      body.notes
    );
    if (!confirmed) {
      return NextResponse.json(
        { error: "Unable to confirm submission." },
        { status: 400 }
      );
    }
    await pushUserWorkspaceToTurso(user.id);
    return NextResponse.json({
      ok: true,
      mode: "external_portal",
      referenceId: confirmed.referenceId ?? null,
      application: confirmed,
    });
  }

  const snap: ApplicantSnapshot = {
    fullName: String(body.applicantSnapshot?.fullName ?? "").trim(),
    email: String(body.applicantSnapshot?.email ?? "").trim(),
    phone: String(body.applicantSnapshot?.phone ?? "").trim(),
    educationLevel: (body.applicantSnapshot?.educationLevel ?? "") as ApplicantSnapshot["educationLevel"],
    institution: String(body.applicantSnapshot?.institution ?? "").trim(),
    fieldOfStudy: String(body.applicantSnapshot?.fieldOfStudy ?? "").trim(),
    yearOfStudy: String(body.applicantSnapshot?.yearOfStudy ?? "").trim(),
    city: String(body.applicantSnapshot?.city ?? "").trim(),
    stateRegion: String(body.applicantSnapshot?.stateRegion ?? "").trim(),
  };

  if (snap.fullName.length < 2 || !EMAIL_RE.test(snap.email)) {
    return NextResponse.json(
      { error: "Please provide a valid full name and email address in Step 1." },
      { status: 400 }
    );
  }

  if (!snap.educationLevel || !snap.institution || !snap.fieldOfStudy) {
    return NextResponse.json(
      {
        error:
          "Education level, school/college/ITI, and course/field are required in Step 1.",
      },
      { status: 400 }
    );
  }

  const answers = body.answers ?? {};
  const opp = existing.opportunity;
  const questions = opp.applicationQuestions ?? [];
  for (const q of questions) {
    const val = String(answers[q.id] ?? "").trim();
    if (q.required && !val) {
      return NextResponse.json(
        { error: `Please answer required question: "${q.label}"` },
        { status: 400 }
      );
    }
    if (q.maxWords && val && countWords(val) > q.maxWords) {
      return NextResponse.json(
        {
          error: `Answer for "${q.label}" exceeds ${q.maxWords} words (currently ${countWords(val)} words).`,
        },
        { status: 400 }
      );
    }
  }

  if (!body.consentConfirmed) {
    return NextResponse.json(
      {
        error:
          "Please confirm accuracy and application consent before finishing.",
      },
      { status: 400 }
    );
  }

  const mode = opp.applicationType ?? "external_portal";
  const docReqs = opp.documentRequirements ?? [];
  const uploadedDocs = existing.documents ?? [];
  const uploadedKeys = new Set(uploadedDocs.map((d) => d.docTypeKey));

  const missingMandatory = docReqs.filter(
    (req) => req.mandatory && !uploadedKeys.has(req.docTypeKey)
  );

  if (mode === "internal_nayora" && missingMandatory.length > 0) {
    return NextResponse.json(
      {
        error: `Please upload mandatory document(s) before submitting: ${missingMandatory
          .map((d) => d.label)
          .join(", ")}`,
        missingMandatoryDocs: missingMandatory.map((d) => d.label),
      },
      { status: 400 }
    );
  }

  const result = submitApplicationWorkflow(user.id, id, {
    mode,
    applicantSnapshot: snap,
    answers,
    consentConfirmed: true,
  });

  if (!result) {
    return NextResponse.json(
      { error: "Unable to complete application workflow." },
      { status: 500 }
    );
  }

  await pushUserWorkspaceToTurso(user.id);

  return NextResponse.json({
    ok: true,
    mode,
    referenceId: result.referenceId,
    externalUrl: mode === "external_portal" ? opp.officialUrl : null,
    application: result.application,
  });
}

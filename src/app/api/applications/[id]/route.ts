import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  deleteApplicationForUser,
  getApplicationForUser,
  updateApplicationForUser,
} from "@/lib/repository";
import { pushUserWorkspaceToTurso } from "@/lib/turso";
import type { ApplicationPriority, ApplicationStatus } from "@/types";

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

const VALID_PRIORITIES: ApplicationPriority[] = ["high", "medium", "low"];

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { id } = await context.params;
  const application = getApplicationForUser(user.id, id);
  if (!application) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404 }
    );
  }
  return NextResponse.json({ application });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { id } = await context.params;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const patch: Parameters<typeof updateApplicationForUser>[2] = {};

    if (body.status !== undefined) {
      const status = String(body.status) as ApplicationStatus;
      if (!VALID_STATUSES.includes(status)) {
        return NextResponse.json(
          { error: "Invalid application status." },
          { status: 400 }
        );
      }
      patch.status = status;
    }

    if (body.priority !== undefined) {
      const priority = String(body.priority) as ApplicationPriority;
      if (!VALID_PRIORITIES.includes(priority)) {
        return NextResponse.json(
          { error: "Invalid priority value." },
          { status: 400 }
        );
      }
      patch.priority = priority;
    }

    if (body.targetSubmissionDate !== undefined) {
      patch.targetSubmissionDate = body.targetSubmissionDate
        ? String(body.targetSubmissionDate)
        : null;
    }
    if (body.outcomeNotes !== undefined) {
      patch.outcomeNotes = String(body.outcomeNotes ?? "");
    }
    if (body.personalNotes !== undefined) {
      patch.personalNotes = String(body.personalNotes ?? "");
    }
    if (body.draftStatement !== undefined) {
      patch.draftStatement = String(body.draftStatement ?? "");
    }
    if (body.referenceId !== undefined) {
      patch.referenceId = body.referenceId
        ? String(body.referenceId).trim().slice(0, 80)
        : null;
    }

    const updated = updateApplicationForUser(user.id, id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Application not found." },
        { status: 404 }
      );
    }

    await pushUserWorkspaceToTurso(user.id);
    return NextResponse.json({ ok: true, application: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update application." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { id } = await context.params;
  const deleted = deleteApplicationForUser(user.id, id);
  if (!deleted) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}

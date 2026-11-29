import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addTaskToApplication,
  deleteApplicationTask,
  toggleApplicationTask,
} from "@/lib/repository";
import type { TaskCategory } from "@/types";

const VALID_TASK_CATEGORIES: TaskCategory[] = [
  "document",
  "essay",
  "reference",
  "verification",
  "submission",
];

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { id } = await context.params;
  const body = (await request.json()) as {
    title?: string;
    category?: TaskCategory;
    dueDate?: string | null;
  };
  const title = (body.title || "").trim();
  if (!title) {
    return NextResponse.json(
      { error: "Checklist item title is required." },
      { status: 400 }
    );
  }
  const category = VALID_TASK_CATEGORIES.includes(
    body.category as TaskCategory
  )
    ? (body.category as TaskCategory)
    : "document";

  const task = addTaskToApplication(
    user.id,
    id,
    title,
    category,
    body.dueDate || null
  );
  if (!task) {
    return NextResponse.json(
      { error: "Application not found." },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true, task });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const body = (await request.json()) as {
    taskId?: string;
    isCompleted?: boolean;
  };
  const taskId = (body.taskId || "").trim();
  if (!taskId) {
    return NextResponse.json(
      { error: "taskId is required." },
      { status: 400 }
    );
  }
  const task = toggleApplicationTask(
    user.id,
    taskId,
    Boolean(body.isCompleted)
  );
  if (!task) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, task });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const taskId = searchParams.get("taskId") || "";
  if (!taskId) {
    return NextResponse.json(
      { error: "taskId is required." },
      { status: 400 }
    );
  }
  const deleted = deleteApplicationTask(user.id, taskId);
  if (!deleted) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

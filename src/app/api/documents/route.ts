import { NextResponse } from "next/server";
import path from "node:path";
import { getSessionUser } from "@/lib/auth";
import { extractDocumentFields } from "@/lib/document-extractor";
import {
  attachVaultDocumentToApplication,
  createUserDocument,
  listUserDocuments,
  mirrorDocumentToVercelBlobIfConfigured,
} from "@/lib/repository";
import { pushUserWorkspaceToTurso } from "@/lib/turso";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

function matchesAllowedSignature(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (mimeType === "application/pdf") {
    return buf.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return false;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", documents: [] },
      { status: 401 }
    );
  }
  const { searchParams } = new URL(request.url);
  const applicationId = searchParams.get("applicationId") || undefined;
  const documents = listUserDocuments(user.id, applicationId);
  return NextResponse.json({ documents, authenticated: true });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to upload application documents." },
        { status: 401 }
      );
    }

    const contentType = request.headers.get("content-type") || "";

    // Reuse existing vault document onto an application
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as {
        reuseDocumentId?: string;
        applicationId?: string;
        docTypeKey?: string;
        label?: string;
        taskId?: string | null;
      };
      if (!body.reuseDocumentId || !body.applicationId) {
        return NextResponse.json(
          { error: "reuseDocumentId and applicationId are required." },
          { status: 400 }
        );
      }
      const attached = attachVaultDocumentToApplication(
        user.id,
        body.reuseDocumentId,
        body.applicationId,
        body.docTypeKey || "supporting_doc",
        body.label || "Supporting Document",
        body.taskId ?? null
      );
      if (!attached) {
        return NextResponse.json(
          { error: "Document or application not found." },
          { status: 404 }
        );
      }
      await pushUserWorkspaceToTurso(user.id);
      return NextResponse.json({ ok: true, document: attached });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const consentRaw = String(formData.get("consentGiven") ?? "").trim();
    const consentGiven = consentRaw === "true" || consentRaw === "1";

    if (!consentGiven) {
      return NextResponse.json(
        {
          error:
            "Please confirm document upload consent before storing personal files.",
        },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No file selected for upload." },
        { status: 400 }
      );
    }

    const ext = path.extname(file.name).toLowerCase();
    const mimeType = (file.type || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG document.",
        },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        {
          error:
            file.size <= 0
              ? "Uploaded file is empty."
              : "File exceeds the 5 MB upload limit.",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!matchesAllowedSignature(mimeType, buffer)) {
      return NextResponse.json(
        {
          error:
            "File contents do not match a valid PDF, JPEG, or PNG document signature.",
        },
        { status: 400 }
      );
    }

    const applicationIdRaw = String(formData.get("applicationId") ?? "").trim();
    const opportunityIdRaw = String(formData.get("opportunityId") ?? "").trim();
    const taskIdRaw = String(formData.get("taskId") ?? "").trim();
    const docTypeKey =
      String(formData.get("docTypeKey") ?? "supporting_doc").trim() ||
      "supporting_doc";
    const label =
      String(formData.get("label") ?? file.name).trim() || file.name;
    const providerScope =
      String(formData.get("providerScope") ?? "general").trim() || "general";
    const expiryRaw = String(formData.get("expiryDate") ?? "").trim();
    const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(expiryRaw) ? expiryRaw : null;

    const extractedFields = await extractDocumentFields({
      buffer,
      mimeType,
      fileName: file.name,
      docTypeKey,
    });

    const created = createUserDocument({
      userId: user.id,
      applicationId: applicationIdRaw || null,
      opportunityId: opportunityIdRaw || null,
      docTypeKey,
      label,
      fileName: file.name,
      mimeType,
      buffer,
      consentGiven: true,
      taskId: taskIdRaw || null,
      extractedFields,
      expiryDate: expiryDate ?? extractedFields.expiryDate ?? null,
      providerScope,
      verificationStatus: "pending_confirmation",
    });

    await mirrorDocumentToVercelBlobIfConfigured(user.id, created.id);
    await pushUserWorkspaceToTurso(user.id);

    return NextResponse.json({
      ok: true,
      document: created,
      requiresConfirmation: true,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "APPLICATION_NOT_FOUND") {
      return NextResponse.json(
        { error: "Target application not found or unauthorized." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Failed to upload document." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  confirmUserDocumentDetails,
  deleteUserDocument,
  readDecryptedUserDocument,
} from "@/lib/repository";
import { verifyDocumentAccessToken } from "@/lib/session-token";
import {
  deleteDocumentFromTurso,
  pushUserWorkspaceToTurso,
} from "@/lib/turso";
import type { DocumentExtractedFields } from "@/types";

export async function GET(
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
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const exp = searchParams.get("exp");
  if ((token || exp) && !verifyDocumentAccessToken(id, user.id, token, exp)) {
    return NextResponse.json(
      { error: "Signed document access link expired or invalid." },
      { status: 403 }
    );
  }

  const found = await readDecryptedUserDocument(user.id, id);
  if (!found) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404 }
    );
  }

  const asDownload = searchParams.get("download") === "1";
  const safeName = found.record.fileName.replace(/["\r\n]/g, "_");
  const bytes = found.bytes;

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": found.record.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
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

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      confirmedFields?: Partial<DocumentExtractedFields>;
      verificationStatus?: "confirmed" | "rejected";
      expiryDate?: string | null;
      providerScope?: string;
      label?: string;
      syncToProfile?: boolean;
    };

    const fields: DocumentExtractedFields = {
      fullName: body.confirmedFields?.fullName?.trim() || undefined,
      institution: body.confirmedFields?.institution?.trim() || undefined,
      scoreOrPercent: body.confirmedFields?.scoreOrPercent?.trim() || undefined,
      annualIncomeInr:
        typeof body.confirmedFields?.annualIncomeInr === "number" &&
        Number.isFinite(body.confirmedFields.annualIncomeInr)
          ? body.confirmedFields.annualIncomeInr
          : null,
      stateRegion: body.confirmedFields?.stateRegion?.trim() || undefined,
      certificateNumber:
        body.confirmedFields?.certificateNumber?.trim() || undefined,
      issueDate: body.confirmedFields?.issueDate?.trim() || undefined,
      expiryDate:
        body.expiryDate ?? body.confirmedFields?.expiryDate?.trim() ?? undefined,
      extractionMethod:
        body.confirmedFields?.extractionMethod || "pdf_text",
      confidenceNote: "Explicitly reviewed and confirmed by student.",
    };

    const expiryNormalized =
      body.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(body.expiryDate.trim())
        ? body.expiryDate.trim()
        : body.expiryDate === null || body.expiryDate === ""
          ? null
          : undefined;

    const updated = confirmUserDocumentDetails({
      userId: user.id,
      documentId: id,
      confirmedFields: fields,
      verificationStatus:
        body.verificationStatus === "rejected" ? "rejected" : "confirmed",
      expiryDate: expiryNormalized,
      providerScope: body.providerScope,
      label: body.label,
      syncToProfile: Boolean(body.syncToProfile),
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Document not found." },
        { status: 404 }
      );
    }

    await pushUserWorkspaceToTurso(user.id);
    return NextResponse.json({ ok: true, document: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update document verification." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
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
  const deleted = deleteUserDocument(user.id, id);
  if (!deleted) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404 }
    );
  }
  await deleteDocumentFromTurso(user.id, id);
  return NextResponse.json({ ok: true });
}

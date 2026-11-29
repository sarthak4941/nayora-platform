import fs from "node:fs";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  deleteUserDocument,
  getUserDocumentWithPath,
} from "@/lib/repository";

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
  const found = getUserDocumentWithPath(user.id, id);
  if (!found || !fs.existsSync(found.filePath)) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const asDownload = searchParams.get("download") === "1";
  const safeName = found.record.fileName.replace(/["\r\n]/g, "_");
  const bytes = fs.readFileSync(found.filePath);

  return new NextResponse(bytes, {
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
  return NextResponse.json({ ok: true });
}

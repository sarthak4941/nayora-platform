"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { ApplicationDocumentRecord } from "@/types";

const DOC_TYPE_PRESETS = [
  { key: "academic_transcript", label: "Academic Marksheet / Transcript" },
  { key: "bonafide_id", label: "Bonafide / Student ID Card" },
  { key: "resume_cv", label: "Resume / CV" },
  { key: "statement_essay", label: "Statement / Proposal PDF" },
  { key: "income_certificate", label: "Income Certificate (Scheme Only)" },
  { key: "domicile_certificate", label: "State Domicile Proof (Optional)" },
  { key: "supporting_doc_1", label: "Other Supporting Document" },
];

export function DocumentVaultPanel({
  initialDocuments,
  authenticated,
}: {
  initialDocuments: ApplicationDocumentRecord[];
  authenticated: boolean;
}) {
  const [docs, setDocs] = useState<ApplicationDocumentRecord[]>(initialDocuments);
  const [docTypeKey, setDocTypeKey] = useState("academic_transcript");
  const [customLabel, setCustomLabel] = useState("");
  const [consentGiven, setConsentGiven] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewDoc, setPreviewDoc] = useState<ApplicationDocumentRecord | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!authenticated) {
      setError("Please sign in to save documents in your Document Vault.");
      return;
    }
    if (!selectedFile) {
      setError("Choose a PDF, JPG, JPEG, or PNG file (max 5 MB).");
      return;
    }
    if (!consentGiven) {
      setError("Please confirm the privacy consent checkbox before uploading.");
      return;
    }

    const preset =
      DOC_TYPE_PRESETS.find((p) => p.key === docTypeKey)?.label ||
      "Supporting Document";
    const label = customLabel.trim() || preset;

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("docTypeKey", docTypeKey);
    formData.append("label", label);
    formData.append("consentGiven", "true");

    setUploading(true);
    setProgress(35);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      setProgress(85);
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: ApplicationDocumentRecord;
      };
      if (!res.ok || !data.document) {
        setError(data.error || "Upload failed.");
        setProgress(0);
        return;
      }
      setProgress(100);
      setDocs((prev) => [data.document!, ...prev]);
      setSelectedFile(null);
      setCustomLabel("");
      setNotice(`Saved "${data.document.fileName}" to your Document Vault.`);
    } catch {
      setError("Network error while uploading document.");
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        setDocs((prev) => prev.filter((d) => d.id !== id));
        if (previewDoc?.id === id) setPreviewDoc(null);
        setNotice("Document removed permanently from your vault.");
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="nayora-panel rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--ny-border)] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
            <FolderLock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ny-text)]">
              Private Student Document Vault
            </h2>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Upload core documents once (PDF, JPG, JPEG, PNG up to 5 MB) and
              reuse them across NAYORA application workflows. Stored privately
              per account — never shared publicly.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--ny-accent-text)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Aadhaar Not Required
        </span>
      </div>

      {authenticated ? (
        <form onSubmit={handleUpload} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vault-doc-type"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Document Type
              </label>
              <select
                id="vault-doc-type"
                value={docTypeKey}
                onChange={(e) => setDocTypeKey(e.target.value)}
                className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              >
                {DOC_TYPE_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="vault-doc-label"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Custom Label (Optional)
              </label>
              <input
                id="vault-doc-label"
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g., Sem 5 Marksheet 2026"
                className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-4">
            <label className="flex cursor-pointer flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
              <Upload className="h-5 w-5 shrink-0 text-[var(--ny-accent-text)]" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--ny-text)]">
                  {selectedFile
                    ? `Selected: ${selectedFile.name} (${Math.max(
                        1,
                        Math.round(selectedFile.size / 1024)
                      )} KB)`
                    : "Choose a PDF, JPG, JPEG, or PNG file (max 5 MB)"}
                </p>
                <p className="text-xs text-[var(--ny-text-muted)]">
                  Files are stored in your private user folder outside public web
                  assets.
                </p>
              </div>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
              <span className="nayora-btn-secondary rounded-lg px-3 py-1.5 text-xs font-semibold">
                Browse File
              </span>
            </label>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[var(--ny-text-secondary)]">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--ny-accent)]"
            />
            <span>
              I confirm this document belongs to me and consent to storing it in my
              private NAYORA Document Vault for opportunity preparation.
            </span>
          </label>

          {uploading && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ny-surface-alt)]">
                <div
                  className="h-full bg-[var(--ny-accent)] transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-[11px] text-[var(--ny-text-muted)]">
                Validating format & saving securely... {progress}%
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3 py-2 text-xs text-[var(--ny-danger-text)]">
              {error}
            </p>
          )}
          {notice && (
            <p className="flex items-center gap-1.5 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3 py-2 text-xs text-[var(--ny-accent-text)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            <span>Upload to Vault</span>
          </button>
        </form>
      ) : (
        <p className="mt-4 text-xs text-[var(--ny-text-muted)]">
          Sign in to manage and reuse uploaded documents across your applications.
        </p>
      )}

      {/* Existing Vault Files */}
      <div className="mt-6 space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
          Stored Vault Files ({docs.length})
        </h3>
        {docs.length === 0 ? (
          <p className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-muted)]">
            No documents uploaded yet. Upload your marksheet, bonafide proof, or
            resume above or during an application workflow.
          </p>
        ) : (
          docs.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ny-text)]">
                    {doc.label}
                  </p>
                  <p className="truncate text-xs text-[var(--ny-text-muted)]">
                    {doc.fileName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB ·{" "}
                    {doc.createdAt.slice(0, 10)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </button>
                <a
                  href={`/api/documents/${encodeURIComponent(doc.id)}?download=1`}
                  className="nayora-btn-secondary inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-medium"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => handleDelete(doc.id)}
                  disabled={deletingId === doc.id}
                  aria-label={`Remove ${doc.fileName}`}
                  className="inline-flex items-center rounded-lg border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-1.5 text-[var(--ny-danger-text)] hover:opacity-85"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inline File Preview Modal */}
      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Document preview: ${previewDoc.fileName}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202A32]/50 p-4"
        >
          <div className="nayora-modal-enter w-full max-w-3xl rounded-2xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-solid)] p-5 shadow-[0_18px_44px_rgba(32,42,50,0.16)]">
            <div className="flex items-center justify-between border-b border-[var(--ny-border)] pb-3">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-[var(--ny-text)]">
                  {previewDoc.label}
                </p>
                <p className="truncate text-xs text-[var(--ny-text-muted)]">
                  {previewDoc.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1.5 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
                aria-label="Close document preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-2">
              {previewDoc.mimeType === "application/pdf" ? (
                <iframe
                  title={previewDoc.fileName}
                  src={`/api/documents/${encodeURIComponent(previewDoc.id)}`}
                  className="h-[60vh] w-full rounded-lg bg-white"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`/api/documents/${encodeURIComponent(previewDoc.id)}`}
                  alt={previewDoc.fileName}
                  className="mx-auto max-h-[60vh] rounded-lg object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

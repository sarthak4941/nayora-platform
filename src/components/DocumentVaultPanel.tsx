"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { isDocumentExpired } from "@/lib/document-matcher";
import type {
  ApplicationDocumentRecord,
  DocumentExtractedFields,
} from "@/types";

const MAX_CLIENT_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_LIST = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);
const ALLOWED_EXT_REGEX = /\.(pdf|jpe?g|png)$/i;

function getSignedDownloadHref(doc: ApplicationDocumentRecord): string {
  const base = doc.signedUrl || `/api/documents/${encodeURIComponent(doc.id)}`;
  return `${base}${base.includes("?") ? "&" : "?"}download=1`;
}

function getSignedPreviewHref(doc: ApplicationDocumentRecord): string {
  return doc.signedUrl || `/api/documents/${encodeURIComponent(doc.id)}`;
}

const DOC_TYPE_PRESETS = [
  { key: "academic_transcript", label: "Academic Marksheet / Latest Transcript" },
  { key: "previous_marksheet", label: "Previous Semester Marksheets" },
  { key: "bonafide_id", label: "Bonafide Certificate" },
  { key: "college_id", label: "College / Institution ID Card" },
  { key: "income_certificate", label: "Income Certificate (Scheme Only)" },
  { key: "caste_certificate", label: "Caste / Category Certificate (If Applicable)" },
  { key: "domicile_certificate", label: "Domicile Certificate" },
  { key: "residence_proof", label: "Residence Proof" },
  { key: "resume_cv", label: "Resume / CV" },
  { key: "passport_photo", label: "Passport-Size Photograph" },
  { key: "student_signature", label: "Student Signature" },
  { key: "bank_details", label: "Bank Details Document (When Required)" },
  { key: "statement_essay", label: "Statement / Proposal PDF" },
  { key: "supporting_doc_1", label: "Other Custom Document" },
];

const CORE_READINESS_CATEGORIES = [
  { key: "academic_transcript", shortLabel: "Latest Marksheet" },
  { key: "bonafide_id", shortLabel: "Bonafide Cert." },
  { key: "college_id", shortLabel: "College ID" },
  { key: "resume_cv", shortLabel: "Resume / CV" },
  { key: "passport_photo", shortLabel: "Passport Photo" },
  { key: "income_certificate", shortLabel: "Income Cert." },
];

function getCategoryLabel(docTypeKey: string): string {
  return (
    DOC_TYPE_PRESETS.find((p) => p.key === docTypeKey)?.label ||
    docTypeKey.replace(/_/g, " ")
  );
}

interface ReviewDraftState {
  label: string;
  fullName: string;
  institution: string;
  scoreOrPercent: string;
  annualIncomeInr: string;
  stateRegion: string;
  certificateNumber: string;
  issueDate: string;
  expiryDate: string;
  providerScope: string;
  extractionMethod: DocumentExtractedFields["extractionMethod"];
  syncToProfile: boolean;
}

function buildReviewDraft(doc: ApplicationDocumentRecord): ReviewDraftState {
  const fields: Partial<DocumentExtractedFields> =
    doc.confirmedFields ?? doc.extractedFields ?? {};
  return {
    label: doc.label,
    fullName: fields.fullName ?? "",
    institution: fields.institution ?? "",
    scoreOrPercent: fields.scoreOrPercent ?? "",
    annualIncomeInr:
      typeof fields.annualIncomeInr === "number"
        ? String(fields.annualIncomeInr)
        : "",
    stateRegion: fields.stateRegion ?? "",
    certificateNumber: fields.certificateNumber ?? "",
    issueDate: fields.issueDate ?? "",
    expiryDate: doc.expiryDate ?? fields.expiryDate ?? "",
    providerScope: doc.providerScope || "general",
    extractionMethod: fields.extractionMethod || "pdf_text",
    syncToProfile: false,
  };
}

export function DocumentVaultPanel({
  initialDocuments,
  authenticated,
}: {
  initialDocuments: ApplicationDocumentRecord[];
  authenticated: boolean;
}) {
  const router = useRouter();
  const [docs, setDocs] = useState<ApplicationDocumentRecord[]>(initialDocuments);
  const [docTypeKey, setDocTypeKey] = useState("academic_transcript");
  const [customLabel, setCustomLabel] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [providerScope, setProviderScope] = useState("general");
  const [consentGiven, setConsentGiven] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewDoc, setPreviewDoc] = useState<ApplicationDocumentRecord | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reviewDocId, setReviewDocId] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<ReviewDraftState | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((doc) => {
      if (filterCategory !== "all" && doc.docTypeKey !== filterCategory) {
        return false;
      }
      if (filterStatus !== "all") {
        const expired = isDocumentExpired(doc.expiryDate);
        if (filterStatus === "expired") {
          if (!expired) return false;
        } else if (
          (doc.verificationStatus || "pending_confirmation") !== filterStatus
        ) {
          return false;
        }
      }
      if (q) {
        const fields = doc.confirmedFields ?? doc.extractedFields;
        const hay = `${doc.label} ${doc.fileName} ${getCategoryLabel(doc.docTypeKey)} ${
          fields?.fullName || ""
        } ${fields?.institution || ""} ${fields?.certificateNumber || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [docs, filterCategory, filterStatus, searchQuery]);

  const presentKeySet = useMemo(
    () => new Set(docs.filter((d) => !isDocumentExpired(d.expiryDate)).map((d) => d.docTypeKey)),
    [docs]
  );

  const openReviewEditor = (doc: ApplicationDocumentRecord) => {
    setError("");
    setReviewDocId(doc.id);
    setReviewDraft(buildReviewDraft(doc));
  };

  const validateSingleFile = (file: File): string | null => {
    if (
      !ALLOWED_EXT_REGEX.test(file.name) ||
      (file.type && !ALLOWED_MIME_LIST.has(file.type.toLowerCase()))
    ) {
      return `"${file.name}": Unsupported format (only PDF, JPG, JPEG, PNG).`;
    }
    if (file.size <= 0 || file.size > MAX_CLIENT_FILE_BYTES) {
      return file.size <= 0
        ? `"${file.name}" appears empty.`
        : `"${file.name}" exceeds the 5 MB vault limit.`;
    }
    return null;
  };

  const handleFilesPicked = (fileList: FileList | null) => {
    setError("");
    if (!fileList || fileList.length === 0) {
      setSelectedFiles([]);
      return;
    }
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      const errMsg = validateSingleFile(file);
      if (errMsg) {
        setError(errMsg);
        setSelectedFiles([]);
        return;
      }
      valid.push(file);
    }
    setSelectedFiles(valid.slice(0, 8));
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!authenticated) {
      setError("Please sign in to save documents in your Document Vault.");
      return;
    }
    if (selectedFiles.length === 0) {
      setError("Choose one or more PDF, JPG, JPEG, or PNG files (max 5 MB each).");
      return;
    }
    if (!consentGiven) {
      setError("Please confirm the privacy consent checkbox before uploading.");
      return;
    }

    const preset =
      DOC_TYPE_PRESETS.find((p) => p.key === docTypeKey)?.label ||
      "Supporting Document";
    const baseLabel = customLabel.trim() || preset;

    setUploading(true);
    const uploadedDocs: ApplicationDocumentRecord[] = [];
    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        setUploadStatusText(
          `Encrypting & uploading ${i + 1} of ${selectedFiles.length}: ${file.name}`
        );
        setProgress(Math.round(((i + 0.5) / selectedFiles.length) * 100));

        const formData = new FormData();
        formData.append("file", file);
        formData.append("docTypeKey", docTypeKey);
        formData.append(
          "label",
          selectedFiles.length > 1
            ? `${baseLabel} (${file.name.replace(/\.[^.]+$/, "")})`
            : baseLabel
        );
        formData.append("providerScope", providerScope);
        if (expiryDate.trim()) {
          formData.append("expiryDate", expiryDate.trim());
        }
        formData.append("consentGiven", "true");

        const res = await fetch("/api/documents", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          document?: ApplicationDocumentRecord;
        };
        if (!res.ok || !data.document) {
          setError(data.error || `Upload failed for "${file.name}".`);
          setProgress(0);
          return;
        }
        uploadedDocs.push(data.document);
        setProgress(Math.round(((i + 1) / selectedFiles.length) * 100));
      }

      setDocs((prev) => [...uploadedDocs, ...prev]);
      setSelectedFiles([]);
      setCustomLabel("");
      setExpiryDate("");
      if (uploadedDocs[0]) {
        openReviewEditor(uploadedDocs[0]);
      }
      setNotice(
        uploadedDocs.length === 1
          ? `Encrypted & stored "${uploadedDocs[0].fileName}". Review extracted fields below and confirm before reusing.`
          : `Encrypted & stored ${uploadedDocs.length} documents to your Document Vault.`
      );
      window.dispatchEvent(new Event("nayora:activity-updated"));
    } catch {
      setError("Network error while uploading document.");
      setProgress(0);
    } finally {
      setUploading(false);
      setUploadStatusText("");
    }
  };

  const handleReplaceDoc = async (
    oldDoc: ApplicationDocumentRecord,
    newFile: File | null
  ) => {
    if (!newFile) return;
    setError("");
    setNotice("");
    const validationErr = validateSingleFile(newFile);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setReplacingId(oldDoc.id);
    try {
      const fd = new FormData();
      fd.append("file", newFile);
      fd.append("docTypeKey", oldDoc.docTypeKey);
      fd.append("label", oldDoc.label);
      fd.append("providerScope", oldDoc.providerScope || "general");
      if (oldDoc.expiryDate) fd.append("expiryDate", oldDoc.expiryDate);
      fd.append("consentGiven", "true");

      const res = await fetch("/api/documents", {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: ApplicationDocumentRecord;
      };
      if (!res.ok || !data.document) {
        setError(data.error || "Replacement upload failed.");
        return;
      }

      await fetch(`/api/documents/${encodeURIComponent(oldDoc.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      }).catch(() => {});

      setDocs((prev) => [
        data.document!,
        ...prev.filter((d) => d.id !== oldDoc.id),
      ]);
      if (previewDoc?.id === oldDoc.id) setPreviewDoc(data.document);
      openReviewEditor(data.document);
      setNotice(`Replaced "${oldDoc.fileName}" with "${data.document.fileName}". Please confirm details below.`);
      window.dispatchEvent(new Event("nayora:activity-updated"));
    } catch {
      setError("Network error while replacing document.");
    } finally {
      setReplacingId(null);
    }
  };

  const handleConfirmVerification = async (
    status: "confirmed" | "rejected"
  ) => {
    if (!reviewDocId || !reviewDraft) return;
    setSavingReview(true);
    setError("");
    setNotice("");
    try {
      const incomeNum = reviewDraft.annualIncomeInr.trim()
        ? Number(reviewDraft.annualIncomeInr.replace(/[^\d]/g, ""))
        : null;
      const res = await fetch(
        `/api/documents/${encodeURIComponent(reviewDocId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            verificationStatus: status,
            label: reviewDraft.label.trim() || undefined,
            providerScope: reviewDraft.providerScope,
            expiryDate: reviewDraft.expiryDate.trim() || null,
            syncToProfile:
              status === "confirmed" ? reviewDraft.syncToProfile : false,
            confirmedFields: {
              fullName: reviewDraft.fullName.trim() || undefined,
              institution: reviewDraft.institution.trim() || undefined,
              scoreOrPercent: reviewDraft.scoreOrPercent.trim() || undefined,
              annualIncomeInr: Number.isFinite(incomeNum) ? incomeNum : null,
              stateRegion: reviewDraft.stateRegion.trim() || undefined,
              certificateNumber:
                reviewDraft.certificateNumber.trim() || undefined,
              issueDate: reviewDraft.issueDate.trim() || undefined,
              expiryDate: reviewDraft.expiryDate.trim() || undefined,
              extractionMethod: reviewDraft.extractionMethod || "pdf_text",
            },
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: ApplicationDocumentRecord;
      };
      if (!res.ok || !data.document) {
        setError(data.error || "Could not update document verification.");
        return;
      }
      setDocs((prev) =>
        prev.map((d) => (d.id === data.document!.id ? data.document! : d))
      );
      setReviewDocId(null);
      setReviewDraft(null);
      setNotice(
        status === "confirmed"
          ? reviewDraft.syncToProfile
            ? `Confirmed "${data.document.label}" and synced verified fields to your Student Profile.`
            : `Confirmed "${data.document.label}" as verified and ready for reuse.`
          : `Flagged "${data.document.label}" as mismatch / rejected.`
      );
      window.dispatchEvent(new Event("nayora:activity-updated"));
      router.refresh();
    } catch {
      setError("Network error while updating verification status.");
    } finally {
      setSavingReview(false);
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
        if (reviewDocId === id) {
          setReviewDocId(null);
          setReviewDraft(null);
        }
        setNotice("Document removed permanently from your vault.");
        window.dispatchEvent(new Event("nayora:activity-updated"));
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
            <div>
              <label
                htmlFor="vault-doc-expiry"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Document Valid Until / Expiry (Optional)
              </label>
              <input
                id="vault-doc-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="vault-doc-scope"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Reuse & Consent Scope
              </label>
              <select
                id="vault-doc-scope"
                value={providerScope}
                onChange={(e) => setProviderScope(e.target.value)}
                className="nayora-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              >
                <option value="general">
                  Reusable Across Applications (Confirm First)
                </option>
                <option value="general_verified">
                  General Reusable Vault Document
                </option>
                <option value="opportunity_only">
                  Single Opportunity Only (Strict Scope)
                </option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-4">
            <label className="flex cursor-pointer flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
              <Upload className="h-5 w-5 shrink-0 text-[var(--ny-accent-text)]" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--ny-text)]">
                  {selectedFiles.length > 0
                    ? selectedFiles.length === 1
                      ? `Selected: ${selectedFiles[0].name} (${Math.max(
                          1,
                          Math.round(selectedFiles[0].size / 1024)
                        )} KB)`
                      : `Selected ${selectedFiles.length} files (${selectedFiles
                          .map((f) => f.name)
                          .join(", ")})`
                    : "Choose one or more PDF, JPG, JPEG, or PNG files (max 5 MB each)"}
                </p>
                <p className="text-xs text-[var(--ny-text-muted)]">
                  Encrypted at rest with AES-256-GCM in private storage — never
                  placed in public web folders.
                </p>
              </div>
              <input
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => handleFilesPicked(e.target.files)}
                className="sr-only"
              />
              <span className="nayora-btn-secondary rounded-lg px-3 py-1.5 text-xs font-semibold">
                Browse Files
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
              I confirm these documents belong to me and consent to storing them
              in my private NAYORA Document Vault for opportunity preparation.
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
                {uploadStatusText || "Validating format & saving securely..."}{" "}
                {progress}%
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

      {/* Extraction Review & Verification Panel */}
      {reviewDocId && reviewDraft && (
        <div className="mt-6 rounded-2xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)]/50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ny-text)]">
                <ClipboardCheck className="h-4 w-4 text-[var(--ny-gold-text)]" />
                <span>Review & Confirm Extracted Document Details</span>
              </h3>
              <p className="mt-1 text-xs text-[var(--ny-text-secondary)]">
                Extraction method:{" "}
                <span className="font-mono-code font-semibold">
                  {reviewDraft.extractionMethod || "pdf_text"}
                </span>
                . Automated extractions are suggestions only — please inspect and
                confirm before reuse.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setReviewDocId(null);
                setReviewDraft(null);
              }}
              className="rounded-lg p-1 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              aria-label="Close document verification drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Document Label
              </label>
              <input
                type="text"
                value={reviewDraft.label}
                onChange={(e) =>
                  setReviewDraft((p) => p && { ...p, label: e.target.value })
                }
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Name on Document
              </label>
              <input
                type="text"
                value={reviewDraft.fullName}
                onChange={(e) =>
                  setReviewDraft((p) => p && { ...p, fullName: e.target.value })
                }
                placeholder="Not detected — enter if visible"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Institution / Issuing Authority
              </label>
              <input
                type="text"
                value={reviewDraft.institution}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, institution: e.target.value }
                  )
                }
                placeholder="College / Board / Tehsildar"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Score / Percentage / CGPA
              </label>
              <input
                type="text"
                value={reviewDraft.scoreOrPercent}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, scoreOrPercent: e.target.value }
                  )
                }
                placeholder="e.g., 88.4% or 8.9 CGPA"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Annual Income (INR)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={reviewDraft.annualIncomeInr}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, annualIncomeInr: e.target.value }
                  )
                }
                placeholder="e.g., 240000"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                State / Domicile Region
              </label>
              <input
                type="text"
                value={reviewDraft.stateRegion}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, stateRegion: e.target.value }
                  )
                }
                placeholder="e.g., Maharashtra"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Certificate / Reference Number
              </label>
              <input
                type="text"
                value={reviewDraft.certificateNumber}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, certificateNumber: e.target.value }
                  )
                }
                placeholder="Certificate ID"
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Issue Date
              </label>
              <input
                type="date"
                value={reviewDraft.issueDate}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, issueDate: e.target.value }
                  )
                }
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ny-text-secondary)]">
                Valid Until / Expiry Date
              </label>
              <input
                type="date"
                value={reviewDraft.expiryDate}
                onChange={(e) =>
                  setReviewDraft(
                    (p) => p && { ...p, expiryDate: e.target.value }
                  )
                }
                className="nayora-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <label className="mt-4 flex items-center gap-2 text-xs text-[var(--ny-text)]">
            <input
              type="checkbox"
              checked={reviewDraft.syncToProfile}
              onChange={(e) =>
                setReviewDraft(
                  (p) => p && { ...p, syncToProfile: e.target.checked }
                )
              }
              className="h-4 w-4 rounded accent-[var(--ny-accent)]"
            />
            <span>
              Also sync verified fields (name, institution, score, annual income,
              state) to my Student Profile
            </span>
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingReview}
              onClick={() => handleConfirmVerification("confirmed")}
              className="nayora-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {savingReview ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Confirm & Mark Verified</span>
            </button>
            <button
              type="button"
              disabled={savingReview}
              onClick={() => handleConfirmVerification("rejected")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--ny-danger-text)] hover:opacity-90 disabled:opacity-60"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Flag Mismatch</span>
            </button>
          </div>
        </div>
      )}

      {/* Core Student Readiness / Missing Document Indicators */}
      {authenticated && (
        <div className="mt-6 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-secondary)]">
              Core Non-Aadhaar Application Readiness Checklist
            </p>
            <span className="text-[11px] text-[var(--ny-text-muted)]">
              Click any missing category to preselect for upload
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {CORE_READINESS_CATEGORIES.map((item) => {
              const present = presentKeySet.has(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setDocTypeKey(item.key)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-90 ${
                    present
                      ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                      : "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                  }`}
                >
                  {present ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                  ) : (
                    <Clock className="h-3 w-3 shrink-0" />
                  )}
                  <span>
                    {item.shortLabel}: {present ? "In Vault" : "Missing"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Existing Vault Files */}
      <div className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-text-muted)]">
            Stored Vault Files ({filteredDocs.length} of {docs.length})
          </h3>
          {docs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ny-text-muted)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vault..."
                  aria-label="Search uploaded documents"
                  className="nayora-input rounded-lg py-1.5 pr-2.5 pl-8 text-xs"
                />
              </div>
              <select
                aria-label="Filter documents by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="nayora-input rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Categories</option>
                {DOC_TYPE_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter documents by verification status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="nayora-input rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="confirmed">Verified</option>
                <option value="pending_confirmation">Needs Verification</option>
                <option value="expired">Expired</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          )}
        </div>
        {docs.length === 0 ? (
          <p className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-muted)]">
            No documents uploaded yet. Upload your marksheets, bonafide proof,
            college ID, or resume above to reuse across applications.
          </p>
        ) : filteredDocs.length === 0 ? (
          <p className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-muted)]">
            No stored documents match your search or category filter.
          </p>
        ) : (
          filteredDocs.map((doc) => {
            const expired = isDocumentExpired(doc.expiryDate);
            const verified = doc.verificationStatus === "confirmed";
            const rejected = doc.verificationStatus === "rejected";
            const details = doc.confirmedFields ?? doc.extractedFields;
            return (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] px-4 py-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-medium text-[var(--ny-text)]">
                        {doc.label}
                      </p>
                      <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ny-text-secondary)]">
                        {getCategoryLabel(doc.docTypeKey)}
                      </span>
                      {expired ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ny-danger-text)]">
                          <AlertTriangle className="h-3 w-3" />
                          Expired ({doc.expiryDate})
                        </span>
                      ) : verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ny-accent-text)]">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified
                        </span>
                      ) : rejected ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ny-danger-text)]">
                          <AlertTriangle className="h-3 w-3" />
                          Needs Re-upload
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ny-gold-text)]">
                          <Clock className="h-3 w-3" />
                          Needs Verification
                        </span>
                      )}
                      {doc.providerScope === "opportunity_only" && (
                        <span className="rounded-full border border-[var(--ny-border-strong)] bg-[var(--ny-surface)] px-2 py-0.5 text-[10px] text-[var(--ny-text-muted)]">
                          Single Opportunity Scope
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--ny-text-muted)]">
                      {doc.fileName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))}{" "}
                      KB · {doc.createdAt.slice(0, 10)}
                      {doc.expiryDate && !expired
                        ? ` · Valid till ${doc.expiryDate}`
                        : ""}
                    </p>
                    {details &&
                      (details.fullName ||
                        details.institution ||
                        details.scoreOrPercent ||
                        details.annualIncomeInr ||
                        details.certificateNumber) && (
                        <p className="mt-1 truncate text-[11px] text-[var(--ny-text-secondary)]">
                          {[
                            details.fullName && `Name: ${details.fullName}`,
                            details.institution &&
                              `Inst: ${details.institution}`,
                            details.scoreOrPercent &&
                              `Score: ${details.scoreOrPercent}`,
                            typeof details.annualIncomeInr === "number" &&
                              `Income: ₹${details.annualIncomeInr.toLocaleString("en-IN")}`,
                            details.certificateNumber &&
                              `Ref: ${details.certificateNumber}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openReviewEditor(doc)}
                    className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>{verified ? "Edit Details" : "Review & Verify"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>
                  <a
                    href={getSignedDownloadHref(doc)}
                    className="nayora-btn-secondary inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  >
                    Download
                  </a>
                  <label className="nayora-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium">
                    {replacingId === doc.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>Replace</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      disabled={replacingId === doc.id}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        e.target.value = "";
                        handleReplaceDoc(doc, file);
                      }}
                    />
                  </label>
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
            );
          })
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
                  src={getSignedPreviewHref(previewDoc)}
                  className="h-[60vh] w-full rounded-lg bg-white"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={getSignedPreviewHref(previewDoc)}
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

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderCheck,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { isDocumentExpired, matchDocumentsForOpportunity } from "@/lib/document-matcher";
import type {
  ApplicantSnapshot,
  ApplicationDocumentRecord,
  ApplicationRecord,
  EducationLevel,
  StudentProfile,
  UserAccount,
} from "@/types";
import { EDUCATION_LEVEL_LABELS } from "@/lib/eligibility";
import { INDIAN_STATES_AND_UTS } from "@/lib/india-data";
import {
  ApplicationTypeBadge,
  CategoryBadge,
  DeadlineBadge,
  DemoDataBadge,
} from "./StatusBadges";
import { useSession } from "./SessionProvider";

const STEPS = [
  { id: 1, title: "Student Details" },
  { id: 2, title: "Questions" },
  { id: 3, title: "Documents" },
  { id: 4, title: "Review" },
  { id: 5, title: "Complete" },
];

const YEAR_OPTIONS = [
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
  "ITI Trade Year",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "Final Year",
  "Master's",
  "PhD",
  "Graduated",
];

function wordCount(text: string): number {
  const clean = text.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

export function ApplyWizardClient({
  user,
  profile,
  initialApplication,
  vaultDocuments,
}: {
  user: UserAccount;
  profile: StudentProfile | null;
  initialApplication: ApplicationRecord;
  vaultDocuments: ApplicationDocumentRecord[];
}) {
  const router = useRouter();
  const { refreshSession } = useSession();

  const opp = initialApplication.opportunity;
  const isInternal = (opp.applicationType ?? "external_portal") === "internal_nayora";
  const docReqs = opp.documentRequirements ?? [];
  const questions = opp.applicationQuestions ?? [];

  const [step, setStep] = useState<number>(() => {
    if (
      initialApplication.status === "submitted" &&
      initialApplication.referenceId
    ) {
      return 5;
    }
    return 1;
  });

  const [snapshot, setSnapshot] = useState<ApplicantSnapshot>(() => ({
    fullName:
      initialApplication.applicantSnapshot?.fullName ||
      profile?.fullName ||
      user.displayName ||
      "",
    email: initialApplication.applicantSnapshot?.email || user.email || "",
    phone:
      initialApplication.applicantSnapshot?.phone || profile?.phone || "",
    educationLevel:
      initialApplication.applicantSnapshot?.educationLevel ||
      profile?.educationLevel ||
      "",
    institution:
      initialApplication.applicantSnapshot?.institution ||
      profile?.institution ||
      "",
    fieldOfStudy:
      initialApplication.applicantSnapshot?.fieldOfStudy ||
      profile?.fieldOfStudy ||
      "",
    yearOfStudy:
      initialApplication.applicantSnapshot?.yearOfStudy ||
      profile?.yearOfStudy ||
      "",
    city: initialApplication.applicantSnapshot?.city || profile?.city || "",
    stateRegion:
      initialApplication.applicantSnapshot?.stateRegion ||
      profile?.stateRegion ||
      "",
  }));

  const [answers, setAnswers] = useState<Record<string, string>>(
    () => initialApplication.answers ?? {}
  );
  const [attachedDocs, setAttachedDocs] = useState<ApplicationDocumentRecord[]>(
    () => initialApplication.documents ?? []
  );
  const [vaultDocs, setVaultDocs] =
    useState<ApplicationDocumentRecord[]>(vaultDocuments);

  const [uploadConsent, setUploadConsent] = useState(
    () => (initialApplication.documents?.length ?? 0) > 0
  );
  const [finalConsent, setFinalConsent] = useState(
    () => Boolean(initialApplication.consentConfirmed)
  );

  const [uploadingDocType, setUploadingDocType] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const [previewDoc, setPreviewDoc] = useState<ApplicationDocumentRecord | null>(
    null
  );
  const [submittedRefId, setSubmittedRefId] = useState<string | null>(
    initialApplication.referenceId ?? null
  );
  const [externalRefInput, setExternalRefInput] = useState<string>(
    initialApplication.referenceId ?? ""
  );
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [externalDone, setExternalDone] = useState<boolean>(
    initialApplication.submittedType === "external_portal"
  );
  const [appStatus, setAppStatus] = useState(initialApplication.status);

  const docMatchReport = useMemo(
    () => matchDocumentsForOpportunity(opp, vaultDocs),
    [opp, vaultDocs]
  );

  const matchByKey = useMemo(() => {
    const map = new Map<string, (typeof docMatchReport.items)[number]>();
    for (const item of docMatchReport.items) {
      map.set(item.docTypeKey, item);
    }
    return map;
  }, [docMatchReport]);

  const missingProfileFields = useMemo(() => {
    const missing: string[] = [];
    if (!snapshot.fullName.trim()) missing.push("Full Name");
    if (!snapshot.email.trim()) missing.push("Email");
    if (!snapshot.phone.trim()) missing.push("Phone");
    if (!snapshot.educationLevel) missing.push("Education Level");
    if (!snapshot.institution.trim()) missing.push("Institution");
    if (!snapshot.fieldOfStudy.trim()) missing.push("Course / Field");
    if (!snapshot.stateRegion.trim()) missing.push("State");
    return missing;
  }, [snapshot]);

  // Map docTypeKey -> latest attached document
  const docByKey = useMemo(() => {
    const map = new Map<string, ApplicationDocumentRecord>();
    for (const doc of attachedDocs) {
      if (!map.has(doc.docTypeKey)) {
        map.set(doc.docTypeKey, doc);
      }
    }
    return map;
  }, [attachedDocs]);

  const missingMandatory = useMemo(
    () => docReqs.filter((req) => req.mandatory && !docByKey.has(req.docTypeKey)),
    [docReqs, docByKey]
  );

  const persistDraft = async (nextStep?: number) => {
    setSavingDraft(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(initialApplication.id)}/submit`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            applicantSnapshot: snapshot,
            answers,
            consentConfirmed: finalConsent,
          }),
        }
      );
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setErrorMsg(d.error || "Unable to save progress.");
        return false;
      }
      if (nextStep !== undefined) {
        setStep(nextStep);
      }
      return true;
    } catch {
      setErrorMsg("Network error saving progress.");
      return false;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleStep1Next = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (snapshot.fullName.trim().length < 2) {
      setErrorMsg("Full name must be at least 2 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(snapshot.email.trim())) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (
      !snapshot.educationLevel ||
      !snapshot.institution.trim() ||
      !snapshot.fieldOfStudy.trim()
    ) {
      setErrorMsg(
        "Education level, college/school/ITI, and course/field are required."
      );
      return;
    }
    await persistDraft(2);
  };

  const handlePrefillFromProfile = () => {
    setErrorMsg("");
    setSnapshot((prev) => ({
      fullName: profile?.fullName || user.displayName || prev.fullName,
      email: user.email || prev.email,
      phone: profile?.phone || prev.phone,
      educationLevel: profile?.educationLevel || prev.educationLevel,
      institution: profile?.institution || prev.institution,
      fieldOfStudy: profile?.fieldOfStudy || prev.fieldOfStudy,
      yearOfStudy: profile?.yearOfStudy || prev.yearOfStudy,
      city: profile?.city || prev.city,
      stateRegion: profile?.stateRegion || prev.stateRegion,
    }));
    setInfoMsg(
      profile
        ? "Autofilled fields from your saved NAYORA Student Profile. Review each field before proceeding."
        : "Filled name and email from your account. Complete the remaining fields to improve autofill accuracy."
    );
  };

  const handleGenerateGroundedDraft = (qId: string, qLabel: string) => {
    const levelLabel = snapshot.educationLevel
      ? EDUCATION_LEVEL_LABELS[snapshot.educationLevel]
      : "student";
    const institutionPart = snapshot.institution
      ? `at ${snapshot.institution}`
      : "";
    const branchPart = snapshot.fieldOfStudy
      ? `in ${snapshot.fieldOfStudy}`
      : "";
    const regionPart = snapshot.stateRegion
      ? `from ${snapshot.stateRegion}`
      : "";
    const draft = `I am ${snapshot.fullName || "a candidate"}, a ${levelLabel} ${branchPart} ${institutionPart} ${regionPart} applying for ${opp.title} (${opp.organization}). [Please add your specific motivation, coursework/project details, and goals related to "${qLabel}" here before submission.]`
      .replace(/\s+/g, " ")
      .trim();

    setAnswers((prev) => ({ ...prev, [qId]: draft }));
    setInfoMsg(
      `Inserted a starter draft for "${qLabel}" using your confirmed profile details. Please edit the bracketed placeholder before submitting.`
    );
  };

  const handleStep2Next = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    for (const q of questions) {
      const value = (answers[q.id] || "").trim();
      if (q.required && !value) {
        setErrorMsg(`Please answer required prompt: "${q.label}"`);
        return;
      }
      if (q.maxWords && wordCount(value) > q.maxWords) {
        setErrorMsg(
          `"${q.label}" has ${wordCount(value)} words — maximum allowed is ${q.maxWords} words.`
        );
        return;
      }
    }
    await persistDraft(3);
  };

  const handleUploadFile = async (
    docTypeKey: string,
    label: string,
    file: File,
    existingToReplaceId?: string
  ) => {
    setErrorMsg("");
    setInfoMsg("");

    if (!uploadConsent) {
      setErrorMsg(
        "Please check the document privacy consent toggle before uploading files."
      );
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("applicationId", initialApplication.id);
    formData.append("opportunityId", opp.id);
    formData.append("docTypeKey", docTypeKey);
    formData.append("label", label);
    formData.append("consentGiven", "true");

    setUploadingDocType(docTypeKey);
    setUploadProgress(40);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      setUploadProgress(85);
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: ApplicationDocumentRecord;
      };
      if (!res.ok || !data.document) {
        setErrorMsg(data.error || "Document upload failed.");
        setUploadProgress(0);
        return;
      }

      if (existingToReplaceId) {
        await fetch(
          `/api/documents/${encodeURIComponent(existingToReplaceId)}`,
          { method: "DELETE", credentials: "same-origin" }
        ).catch(() => {});
      }

      setAttachedDocs((prev) => [
        data.document!,
        ...prev.filter((d) => d.id !== existingToReplaceId),
      ]);
      setVaultDocs((prev) => [
        data.document!,
        ...prev.filter((d) => d.id !== existingToReplaceId),
      ]);
      setUploadProgress(100);
      setInfoMsg(
        `Encrypted & uploaded "${data.document.fileName}" for ${label}. Confirm extracted fields in your Document Vault to mark it verified.`
      );
      window.dispatchEvent(new Event("nayora:activity-updated"));
    } catch {
      setErrorMsg("Network error while uploading document.");
      setUploadProgress(0);
    } finally {
      setUploadingDocType(null);
    }
  };

  const handleReuseVaultDoc = async (
    vaultDocId: string,
    docTypeKey: string,
    label: string
  ) => {
    if (!vaultDocId) return;
    const chosen = vaultDocs.find((v) => v.id === vaultDocId);
    if (chosen && isDocumentExpired(chosen.expiryDate)) {
      setErrorMsg(
        `"${chosen.fileName}" expired on ${chosen.expiryDate}. Please upload a valid replacement before attaching.`
      );
      return;
    }
    setUploadingDocType(docTypeKey);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          reuseDocumentId: vaultDocId,
          applicationId: initialApplication.id,
          docTypeKey,
          label,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        document?: ApplicationDocumentRecord;
      };
      if (!res.ok || !data.document) {
        setErrorMsg(data.error || "Could not reuse vault document.");
        return;
      }
      setAttachedDocs((prev) => [data.document!, ...prev]);
      setUploadConsent(true);
      setInfoMsg(
        chosen && chosen.verificationStatus !== "confirmed"
          ? `Attached "${data.document.fileName}" (note: its details are still unverified in your Vault — verify them before final submission).`
          : `Attached confirmed Vault document "${data.document.fileName}".`
      );
      window.dispatchEvent(new Event("nayora:activity-updated"));
    } finally {
      setUploadingDocType(null);
    }
  };

  const handleRemoveDoc = async (docId: string) => {
    setErrorMsg("");
    const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      setAttachedDocs((prev) => prev.filter((d) => d.id !== docId));
      if (previewDoc?.id === docId) setPreviewDoc(null);
      setInfoMsg("Document removed.");
    }
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    if (!finalConsent) {
      setErrorMsg("Please tick the accuracy and consent confirmation checkbox.");
      return;
    }

    if (isInternal && missingMandatory.length > 0) {
      setErrorMsg(
        `Missing mandatory documents: ${missingMandatory
          .map((m) => m.label)
          .join(", ")}. Please upload them in Step 3.`
      );
      return;
    }

    setSubmittingFinal(true);
    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(initialApplication.id)}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            applicantSnapshot: snapshot,
            answers,
            consentConfirmed: true,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        mode?: "internal_nayora" | "external_portal";
        referenceId?: string | null;
        externalUrl?: string | null;
        application?: ApplicationRecord;
      };

      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Unable to complete submission.");
        return;
      }

      if (data.mode === "internal_nayora") {
        setSubmittedRefId(data.referenceId ?? "NYR-2026-CONFIRM");
        setAppStatus("submitted");
      } else {
        setExternalDone(true);
        setAppStatus(data.application?.status ?? "ready_to_apply");
      }
      await refreshSession();
      window.dispatchEvent(new Event("nayora:activity-updated"));
      router.refresh();
      setStep(5);
    } catch {
      setErrorMsg("Network error submitting application.");
    } finally {
      setSubmittingFinal(false);
    }
  };

  const handleMarkExternalSubmitted = async () => {
    setSubmittingFinal(true);
    setErrorMsg("");
    setInfoMsg("");
    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(initialApplication.id)}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            action: "confirm_external_submission",
            referenceId: externalRefInput.trim() || null,
            notes: "Student confirmed submission on the official portal.",
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        referenceId?: string | null;
      };
      if (res.ok && data.ok) {
        setAppStatus("submitted");
        if (data.referenceId) setSubmittedRefId(data.referenceId);
        setInfoMsg(
          data.referenceId
            ? `Confirmed external submission! Reference ID "${data.referenceId}" recorded in Tracker.`
            : "Confirmed external portal submission and updated Application Tracker."
        );
        window.dispatchEvent(new Event("nayora:activity-updated"));
        router.refresh();
      } else {
        setErrorMsg(data.error || "Failed to confirm external submission.");
      }
    } catch {
      setErrorMsg("Network error while confirming external submission.");
    } finally {
      setSubmittingFinal(false);
    }
  };

  const handleCopyAutofillSummary = async () => {
    const lines = [
      `Opportunity: ${opp.title} (${opp.organization})`,
      `Applicant Name: ${snapshot.fullName}`,
      `Email: ${snapshot.email}`,
      `Phone: ${snapshot.phone || "Not provided"}`,
      `Education: ${
        snapshot.educationLevel
          ? EDUCATION_LEVEL_LABELS[snapshot.educationLevel]
          : "Not provided"
      }`,
      `Institution: ${snapshot.institution}`,
      `Course / Field: ${snapshot.fieldOfStudy} (${snapshot.yearOfStudy || "N/A"})`,
      `Location: ${snapshot.city || "—"}, ${snapshot.stateRegion || "India"}`,
      "",
      "Prepared Answers:",
      ...questions.map(
        (q, i) => `Q${i + 1}. ${q.label}\n${answers[q.id] || "(blank)"}\n`
      ),
      "Attached Documents:",
      ...attachedDocs.map((d) => `- ${d.label}: ${d.fileName}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setErrorMsg("Clipboard access denied by browser — copy manually from summary.");
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="nayora-panel rounded-2xl p-6">
        <Link
          href={`/opportunities/${opp.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ny-text-muted)] hover:text-[var(--ny-accent-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {opp.title}</span>
        </Link>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={opp.category} />
              <DeadlineBadge
                deadline={opp.deadline}
                deadlineType={opp.deadlineType}
              />
              <DemoDataBadge status={opp.verificationStatus} />
              <ApplicationTypeBadge applicationType={opp.applicationType} />
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold text-[var(--ny-text)] sm:text-3xl">
              Apply: {opp.title}
            </h1>
            <p className="mt-1 text-sm text-[var(--ny-text-muted)]">
              {opp.organization} · {opp.stipendOrAmountLabel}
            </p>
          </div>
          <Link
            href={`/copilot?opportunity=${opp.slug}`}
            className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
            <span>Ask Copilot</span>
          </Link>
        </div>

        {/* 5-Step Indicator */}
        <nav aria-label="Application workflow steps" className="mt-6">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {STEPS.map((s) => {
              const current = step === s.id;
              const done = step > s.id || (s.id === 5 && submittedRefId);
              return (
                <li key={`wizard-step-${s.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (s.id <= 4 || submittedRefId || externalDone) {
                        setStep(s.id);
                      }
                    }}
                    disabled={s.id === 5 && !submittedRefId && !externalDone}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                      current
                        ? "border-[var(--ny-accent)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)] font-semibold"
                        : done
                          ? "border-[var(--ny-accent-border)] bg-[var(--ny-surface-alt)] text-[var(--ny-text)]"
                          : "border-[var(--ny-border)] bg-[var(--ny-surface-alt)]/50 text-[var(--ny-text-muted)]"
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        current
                          ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)]"
                          : done
                            ? "bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                            : "bg-[var(--ny-surface-elevated)] text-[var(--ny-text-muted)]"
                      }`}
                    >
                      {done && !current ? <Check className="h-3 w-3" /> : s.id}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {/* Feedback / Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] p-4 text-sm text-[var(--ny-danger-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {infoMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] p-4 text-sm text-[var(--ny-accent-text)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      {/* STEP 1: STUDENT DETAILS */}
      {step === 1 && (
        <form
          onSubmit={handleStep1Next}
          className="nayora-panel rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
                Step 1: Confirm Your Student Details
              </h2>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                Autofilled from your verified NAYORA profile. Review carefully
                before continuing — missing fields are flagged below.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrefillFromProfile}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--ny-gold-text)]" />
              <span>Re-sync from Profile</span>
            </button>
          </div>

          {missingProfileFields.length > 0 && (
            <div className="rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] px-4 py-3 text-xs text-[var(--ny-gold-text)]">
              <strong>Autofill needs input:</strong> Please fill{" "}
              {missingProfileFields.join(", ")} for complete application packet
              preparation.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="apply-name"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Full Name *
              </label>
              <input
                id="apply-name"
                type="text"
                required
                value={snapshot.fullName}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, fullName: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="apply-email"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Email Address *
              </label>
              <input
                id="apply-email"
                type="email"
                required
                value={snapshot.email}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, email: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="apply-phone"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Phone Number (Optional)
              </label>
              <input
                id="apply-phone"
                type="tel"
                placeholder="+91 98XXXXXX10"
                value={snapshot.phone}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, phone: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="apply-edu"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Education Level *
              </label>
              <select
                id="apply-edu"
                required
                value={snapshot.educationLevel}
                onChange={(e) =>
                  setSnapshot((s) => ({
                    ...s,
                    educationLevel: e.target.value as EducationLevel | "",
                  }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="">Select education stage...</option>
                {(
                  Object.entries(EDUCATION_LEVEL_LABELS) as Array<
                    [EducationLevel, string]
                  >
                ).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="apply-institution"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                School / ITI / Polytechnic / College *
              </label>
              <input
                id="apply-institution"
                type="text"
                required
                value={snapshot.institution}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, institution: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="apply-course"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Course / Trade / Branch *
              </label>
              <input
                id="apply-course"
                type="text"
                required
                value={snapshot.fieldOfStudy}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, fieldOfStudy: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="apply-year"
                className="block text-xs font-medium text-[var(--ny-text-secondary)]"
              >
                Current Year / Class
              </label>
              <select
                id="apply-year"
                value={snapshot.yearOfStudy}
                onChange={(e) =>
                  setSnapshot((s) => ({ ...s, yearOfStudy: e.target.value }))
                }
                className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="">Select year...</option>
                {YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="apply-city"
                  className="block text-xs font-medium text-[var(--ny-text-secondary)]"
                >
                  City / Town
                </label>
                <input
                  id="apply-city"
                  type="text"
                  value={snapshot.city}
                  onChange={(e) =>
                    setSnapshot((s) => ({ ...s, city: e.target.value }))
                  }
                  className="nayora-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="apply-state"
                  className="block text-xs font-medium text-[var(--ny-text-secondary)]"
                >
                  State / UT
                </label>
                <select
                  id="apply-state"
                  value={snapshot.stateRegion}
                  onChange={(e) =>
                    setSnapshot((s) => ({ ...s, stateRegion: e.target.value }))
                  }
                  className="nayora-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="">Select State...</option>
                  {INDIAN_STATES_AND_UTS.filter((s) => s !== "Pan-India").map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end border-t border-[var(--ny-border)] pt-4">
            <button
              key="btn-step1-next"
              type="submit"
              disabled={savingDraft}
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              {savingDraft && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save & Continue to Questions</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: OPPORTUNITY QUESTIONS */}
      {step === 2 && (
        <form
          onSubmit={handleStep2Next}
          className="nayora-panel rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
              Step 2: Opportunity-Specific Questions
            </h2>
            <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
              Tailored specifically for {opp.title}. Your responses save safely
              to your private NAYORA application draft.
            </p>
          </div>

          <div className="space-y-5">
            {questions.map((q) => {
              const val = answers[q.id] ?? "";
              const wc = wordCount(val);
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label
                      htmlFor={`q-${q.id}`}
                      className="text-sm font-semibold text-[var(--ny-text)]"
                    >
                      {q.label}{" "}
                      {q.required ? (
                        <span className="text-[var(--ny-gold-text)]">*</span>
                      ) : (
                        <span className="text-xs font-normal text-[var(--ny-text-muted)]">
                          (Optional)
                        </span>
                      )}
                    </label>
                    <span className="font-mono-code text-[11px] text-[var(--ny-text-muted)]">
                      {wc} {q.maxWords ? `/ ~${q.maxWords} words` : "words"}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ny-text-muted)]">
                      Draft using your real profile or type your own response:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleGenerateGroundedDraft(q.id, q.label)}
                      className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                    >
                      <Sparkles className="h-3 w-3 text-[var(--ny-gold-text)]" />
                      <span>Prepare Starter Draft</span>
                    </button>
                  </div>
                  <textarea
                    id={`q-${q.id}`}
                    rows={4}
                    required={q.required}
                    value={val}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder={q.placeholder}
                    className="nayora-input mt-2.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
            <button
              key="btn-step2-back"
              type="button"
              onClick={() => setStep(1)}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button
              key="btn-step2-next"
              type="submit"
              disabled={savingDraft}
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              {savingDraft && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save & Continue to Documents</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: DOCUMENT UPLOAD */}
      {step === 3 && (
        <div className="nayora-panel rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
                Step 3: Required & Supporting Documents
              </h2>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                Upload PDF, JPG, JPEG, or PNG files (max 5 MB each) or reuse
                from your private Document Vault.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-3 py-1 text-xs font-medium text-[var(--ny-accent-text)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Private Storage · Aadhaar Not Requested
            </span>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-4 text-xs text-[var(--ny-text-secondary)]">
            <input
              type="checkbox"
              checked={uploadConsent}
              onChange={(e) => setUploadConsent(e.target.checked)}
              data-testid="upload-consent-checkbox"
              className="mt-0.5 h-4 w-4 rounded accent-[var(--ny-accent)]"
            />
            <span>
              <strong>Consent Confirmation:</strong> I confirm uploaded files are
              genuine and consent to NAYORA storing them in my private student
              storage for this application checklist.
            </span>
          </label>

          <div className="space-y-4">
            {docReqs.map((req) => {
              const attached = docByKey.get(req.docTypeKey);
              const matchItem = matchByKey.get(req.docTypeKey);
              const isUploading = uploadingDocType === req.docTypeKey;
              return (
                <div
                  key={req.id}
                  data-testid={`doc-req-${req.docTypeKey}`}
                  className="rounded-2xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[var(--ny-text)]">
                          {req.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            req.mandatory
                              ? "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                              : "border border-[var(--ny-border)] bg-[var(--ny-surface-elevated)] text-[var(--ny-text-muted)]"
                          }`}
                        >
                          {req.mandatory ? "Mandatory" : "Optional"}
                        </span>
                        {matchItem && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              matchItem.status === "available"
                                ? "border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]"
                                : matchItem.status === "needs_verification"
                                  ? "border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]"
                                  : "border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] text-[var(--ny-danger-text)]"
                            }`}
                          >
                            {matchItem.status === "available"
                              ? "Vault Match Ready"
                              : matchItem.status === "needs_verification"
                                ? "Needs Verification"
                                : matchItem.status === "expired"
                                  ? "Expired in Vault"
                                  : "Missing"}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                        {req.helperText} ({req.acceptedFormats.join(", ").toUpperCase()} · Max{" "}
                        {req.maxSizeMb} MB)
                      </p>
                      {matchItem && !attached && (
                        <p className="mt-1 text-[11px] text-[var(--ny-text-secondary)]">
                          {matchItem.reason}
                        </p>
                      )}
                    </div>
                  </div>

                  {isUploading && (
                    <div className="mt-3 space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ny-surface)]">
                        <div
                          className="h-full bg-[var(--ny-accent)] transition-all duration-300"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[var(--ny-text-muted)]">
                        Uploading & validating... {uploadProgress}%
                      </p>
                    </div>
                  )}

                  {attached ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-4 py-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FolderCheck className="h-4 w-4 shrink-0 text-[var(--ny-accent-text)]" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--ny-text)]">
                            {attached.fileName}
                          </p>
                          <p className="text-[11px] text-[var(--ny-text-muted)]">
                            Uploaded · {Math.max(1, Math.round(attached.sizeBytes / 1024))} KB
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(attached)}
                          className="nayora-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Preview</span>
                        </button>
                        <label className="nayora-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium">
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Replace</span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                handleUploadFile(
                                  req.docTypeKey,
                                  req.label,
                                  file,
                                  attached.id
                                );
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveDoc(attached.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ny-danger-border)] bg-[var(--ny-danger-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--ny-danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <label className="nayora-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          data-testid={`file-input-${req.docTypeKey}`}
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleUploadFile(req.docTypeKey, req.label, file);
                            }
                          }}
                        />
                      </label>

                      {vaultDocs.length > 0 && (
                        <select
                          aria-label={`Reuse vault document for ${req.label}`}
                          defaultValue=""
                          onChange={(e) =>
                            handleReuseVaultDoc(
                              e.target.value,
                              req.docTypeKey,
                              req.label
                            )
                          }
                          className="nayora-input rounded-xl px-3 py-2 text-xs"
                        >
                          <option value="">Or reuse from Document Vault...</option>
                          {vaultDocs.map((vd) => {
                            const expired = isDocumentExpired(vd.expiryDate);
                            const tag = expired
                              ? " [Expired]"
                              : vd.verificationStatus === "confirmed"
                                ? " [Verified]"
                                : " [Pending Verification]";
                            return (
                              <option
                                key={vd.id}
                                value={vd.id}
                                disabled={expired}
                              >
                                {vd.label} — {vd.fileName}
                                {tag}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {missingMandatory.length > 0 && (
            <div className="rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-4 text-xs text-[var(--ny-gold-text)]">
              <strong>Missing Mandatory Documents ({missingMandatory.length}):</strong>{" "}
              {missingMandatory.map((m) => m.label).join(", ")}
              {isInternal
                ? " — required before Type A submission inside NAYORA."
                : " — upload now to track readiness before opening the external portal."}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
            <button
              key="btn-step3-back"
              type="button"
              onClick={() => setStep(2)}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button
              key="btn-step3-next"
              type="button"
              onClick={() => setStep(4)}
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <span>Review Application</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: REVIEW & SUBMIT CONSENT */}
      {step === 4 && (
        <form
          onSubmit={handleFinalSubmit}
          className="nayora-panel rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
                Step 4: Review Your Application
              </h2>
              <p className="mt-1 text-xs text-[var(--ny-text-muted)]">
                Verify every field, answer, and document before completing Step 5.
              </p>
            </div>
            <ApplicationTypeBadge applicationType={opp.applicationType} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                  Student Details
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-medium text-[var(--ny-gold-text)] hover:underline"
                >
                  Edit
                </button>
              </div>
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ny-text-muted)]">Name</dt>
                  <dd className="font-semibold text-[var(--ny-text)]">
                    {snapshot.fullName}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ny-text-muted)]">Email</dt>
                  <dd className="text-[var(--ny-text)]">{snapshot.email}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ny-text-muted)]">Education</dt>
                  <dd className="text-[var(--ny-text)]">
                    {snapshot.educationLevel
                      ? EDUCATION_LEVEL_LABELS[snapshot.educationLevel]
                      : "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ny-text-muted)]">Institution</dt>
                  <dd className="text-right text-[var(--ny-text)]">
                    {snapshot.institution}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ny-text-muted)]">Course & State</dt>
                  <dd className="text-right text-[var(--ny-text)]">
                    {snapshot.fieldOfStudy} · {snapshot.stateRegion || "India"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                  Document Check ({attachedDocs.length} attached)
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-medium text-[var(--ny-gold-text)] hover:underline"
                >
                  Edit
                </button>
              </div>
              <ul className="mt-3 space-y-1.5 text-xs">
                {docReqs.map((req) => {
                  const hasDoc = docByKey.get(req.docTypeKey);
                  return (
                    <li
                      key={req.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-[var(--ny-text-secondary)]">
                        {req.label}
                      </span>
                      {hasDoc ? (
                        <span className="shrink-0 font-semibold text-[var(--ny-accent-text)]">
                          Ready ({hasDoc.fileName})
                        </span>
                      ) : (
                        <span className="shrink-0 font-semibold text-[var(--ny-gold-text)]">
                          {req.mandatory ? "Missing (Mandatory)" : "Skipped"}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ny-accent-text)]">
                Your Question Responses
              </h3>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs font-medium text-[var(--ny-gold-text)] hover:underline"
              >
                Edit
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {questions.map((q) => (
                <div key={q.id} className="text-xs">
                  <p className="font-semibold text-[var(--ny-text)]">
                    {q.label}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-[var(--ny-text-secondary)]">
                    {answers[q.id]?.trim() || "No response entered."}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Transparent Type A vs Type B notice */}
          {!isInternal && (
            <div className="rounded-xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] p-4 text-xs text-[var(--ny-gold-text)]">
              <strong>External Official Portal Notice (Type B):</strong> Final
              submission for {opp.title} completes on the organizer’s official
              site ({opp.officialUrl}). Completing Step 5 marks your tracker as{" "}
              <strong>Ready to Apply</strong> and logs your portal handoff
              honestly without claiming false completion.
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs text-[var(--ny-text-secondary)]">
            <input
              type="checkbox"
              checked={finalConsent}
              onChange={(e) => setFinalConsent(e.target.checked)}
              data-testid="final-consent-checkbox"
              className="mt-0.5 h-4 w-4 rounded accent-[var(--ny-accent)]"
            />
            <span>
              I confirm that my applicant details, statement answers, and attached
              documents are true and ready for this application.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ny-border)] pt-4">
            <button
              key="btn-step4-back"
              type="button"
              onClick={() => setStep(3)}
              className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Documents</span>
            </button>

            <button
              key="btn-step4-submit"
              type="submit"
              disabled={submittingFinal}
              data-testid="submit-application-button"
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm disabled:opacity-60"
            >
              {submittingFinal ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isInternal ? (
                <ClipboardCheck className="h-4 w-4" />
              ) : (
                <ExternalLink className="h-4 w-4" />
              )}
              <span>
                {isInternal
                  ? "Submit Application Inside NAYORA"
                  : "Save Readiness & Continue to External Portal"}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* STEP 5: COMPLETION CONFIRMATION */}
      {step === 5 && (
        <div className="nayora-panel rounded-2xl p-6 sm:p-8">
          {isInternal && submittedRefId ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] text-[var(--ny-accent-text)]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <span className="font-mono-code text-xs uppercase tracking-wider text-[var(--ny-accent-text)]">
                    Type A · Submitted Inside NAYORA
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[var(--ny-text)]">
                    Application Submitted Successfully
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ny-text-secondary)]">
                    Your application packet, answers, and {attachedDocs.length}{" "}
                    document(s) have been recorded for{" "}
                    <strong>{opp.title}</strong>.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--ny-accent-border)] bg-[var(--ny-surface-alt)] p-5">
                <p className="text-xs uppercase tracking-wider text-[var(--ny-text-muted)]">
                  Generated Reference ID
                </p>
                <p
                  data-testid="submitted-reference-id"
                  className="mt-1 font-mono-code text-2xl font-bold text-[var(--ny-gold-text)]"
                >
                  {submittedRefId}
                </p>
                <p className="mt-2 text-xs text-[var(--ny-text-muted)]">
                  Application status is now <strong>Submitted / Applied</strong> in
                  your Application Tracker with full activity history.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--ny-gold-border)] bg-[var(--ny-gold-soft)] text-[var(--ny-gold-text)]">
                  <ExternalLink className="h-6 w-6" />
                </div>
                <div>
                  <span className="font-mono-code text-xs uppercase tracking-wider text-[var(--ny-gold-text)]">
                    Type B · External Official Portal Handoff
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[var(--ny-text)]">
                    Your Packet Is Ready for the Official Portal
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ny-text-secondary)]">
                    NAYORA has saved your details, question drafts, and{" "}
                    {attachedDocs.length} uploaded document(s). Because final
                    submission happens externally, tracker status is recorded honestly
                    as{" "}
                    <strong className="uppercase">{appStatus.replace(/_/g, " ")}</strong>.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--ny-text)]">
                      Autofill Summary Pack (Copy-Ready for Official Portal)
                    </h3>
                    <p className="text-[11px] text-[var(--ny-text-muted)]">
                      NAYORA never bypasses portal logins or CAPTCHAs. Copy your
                      reviewed details below while completing the official portal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAutofillSummary}
                    className="nayora-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>
                      {copiedSummary ? "Copied Summary!" : "Copy Autofill Pack"}
                    </span>
                  </button>
                </div>

                <div className="grid gap-2 rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-solid)] p-3.5 text-xs sm:grid-cols-2">
                  <p>
                    <span className="text-[var(--ny-text-muted)]">Name:</span>{" "}
                    <strong className="text-[var(--ny-text)]">
                      {snapshot.fullName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[var(--ny-text-muted)]">Email:</span>{" "}
                    <strong className="text-[var(--ny-text)]">
                      {snapshot.email}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[var(--ny-text-muted)]">Phone:</span>{" "}
                    <strong className="text-[var(--ny-text)]">
                      {snapshot.phone || "Not added"}
                    </strong>
                  </p>
                  <p>
                    <span className="text-[var(--ny-text-muted)]">
                      Institution:
                    </span>{" "}
                    <strong className="text-[var(--ny-text)]">
                      {snapshot.institution}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={opp.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Official Portal ({opp.sourceName})</span>
                  </a>
                </div>

                {appStatus !== "submitted" ? (
                  <div className="rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)]/50 p-4 space-y-3">
                    <p className="text-xs font-semibold text-[var(--ny-text)]">
                      Finished submitting on the official portal? Record your
                      acknowledgement below:
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        value={externalRefInput}
                        onChange={(e) => setExternalRefInput(e.target.value)}
                        placeholder="Optional portal acknowledgement / reference ID"
                        className="nayora-input min-w-[240px] flex-1 rounded-xl px-3.5 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleMarkExternalSubmitted}
                        disabled={submittingFinal}
                        className="nayora-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        {submittingFinal ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ny-accent-text)]" />
                        )}
                        <span>Confirm Submitted on Official Portal</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--ny-accent-border)] bg-[var(--ny-accent-soft)] px-4 py-3 text-xs text-[var(--ny-accent-text)]">
                    <strong>Submission Confirmed:</strong> Recorded as{" "}
                    <span className="font-mono-code font-bold">Submitted</span>
                    {submittedRefId
                      ? ` with portal reference ${submittedRefId}`
                      : ""}
                    .
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3 border-t border-[var(--ny-border)] pt-5">
            <Link
              href="/applications"
              className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <FileText className="h-4 w-4" />
              <span>View in Application Tracker</span>
            </Link>
            <Link
              href="/opportunities"
              className="nayora-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              <span>Browse More Opportunities</span>
            </Link>
          </div>
        </div>
      )}

      {/* Preview Modal */}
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
                aria-label="Close document preview"
                className="rounded-lg p-1.5 text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl border border-[var(--ny-border)] bg-[var(--ny-surface-alt)] p-2">
              {previewDoc.mimeType === "application/pdf" ? (
                <iframe
                  title={previewDoc.fileName}
                  src={
                    previewDoc.signedUrl ||
                    `/api/documents/${encodeURIComponent(previewDoc.id)}`
                  }
                  className="h-[60vh] w-full rounded-lg bg-white"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={
                    previewDoc.signedUrl ||
                    `/api/documents/${encodeURIComponent(previewDoc.id)}`
                  }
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

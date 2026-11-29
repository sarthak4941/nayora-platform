import type {
  ApplicationDocumentRecord,
  DocumentMatchItem,
  DocumentMatchReport,
  Opportunity,
} from "../types/index.ts";

function inferDocTypeKeyFromLabel(label: string, idx: number): string {
  const lower = label.toLowerCase();
  if (lower.includes("marksheet") || lower.includes("transcript")) {
    return "academic_transcript";
  }
  if (lower.includes("bonafide") || lower.includes("student id")) {
    return "bonafide_id";
  }
  if (lower.includes("resume") || lower.includes("cv")) {
    return "resume_cv";
  }
  if (lower.includes("income")) {
    return "income_certificate";
  }
  if (lower.includes("domicile") || lower.includes("residence")) {
    return "domicile_certificate";
  }
  if (lower.includes("caste") || lower.includes("category")) {
    return "category_certificate";
  }
  if (lower.includes("statement") || lower.includes("proposal") || lower.includes("sop")) {
    return "statement_essay";
  }
  return `supporting_doc_${idx + 1}`;
}

export function isDocumentExpired(
  expiryDate: string | null | undefined,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (!expiryDate) return false;
  const normalized = expiryDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized < referenceDateIso;
}

/**
 * Compares official opportunity document requirements against the student's Document Vault,
 * classifying each item strictly into Available, Missing, Expired, or Needs Verification
 * without assuming documents fit every provider automatically.
 */
export function matchDocumentsForOpportunity(
  opportunity: Opportunity,
  studentDocs: ApplicationDocumentRecord[],
  referenceDateIso = new Date().toISOString().slice(0, 10)
): DocumentMatchReport {
  const requirements =
    opportunity.documentRequirements &&
    opportunity.documentRequirements.length > 0
      ? opportunity.documentRequirements
      : opportunity.requiredDocuments.map((label, idx) => ({
          id: `req-${opportunity.id}-${idx + 1}`,
          docTypeKey: inferDocTypeKeyFromLabel(label, idx),
          label,
          mandatory: idx < 2,
          acceptedFormats: ["pdf", "jpg", "jpeg", "png"] as Array<
            "pdf" | "jpg" | "jpeg" | "png"
          >,
          maxSizeMb: 5,
          sensitiveIdentity: /income|caste|domicile|bank|id/i.test(label),
          helperText: `Required for ${opportunity.organization}: ${label}`,
        }));

  const items: DocumentMatchItem[] = [];

  for (const req of requirements) {
    // Filter candidates allowed for reuse in this opportunity
    const candidates = studentDocs.filter((doc) => {
      if (
        doc.providerScope === "opportunity_only" &&
        doc.opportunityId &&
        doc.opportunityId !== opportunity.id
      ) {
        return false;
      }
      if (doc.docTypeKey === req.docTypeKey) return true;
      const docWords = `${doc.label} ${doc.fileName}`.toLowerCase();
      const reqKeywords = req.label
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 5);
      return reqKeywords.some((kw) => docWords.includes(kw));
    });

    // Prefer already-attached doc for this opportunity, then confirmed reusable docs
    const sorted = [...candidates].sort((a, b) => {
      const aConfirmed = a.verificationStatus === "confirmed" ? 1 : 0;
      const bConfirmed = b.verificationStatus === "confirmed" ? 1 : 0;
      if (bConfirmed !== aConfirmed) return bConfirmed - aConfirmed;
      const aExp = isDocumentExpired(a.expiryDate, referenceDateIso) ? 1 : 0;
      const bExp = isDocumentExpired(b.expiryDate, referenceDateIso) ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      return b.createdAt.localeCompare(a.createdAt);
    });

    const best = sorted[0] ?? null;

    if (!best) {
      items.push({
        requirementId: req.id,
        docTypeKey: req.docTypeKey,
        label: req.label,
        mandatory: req.mandatory,
        helperText: req.helperText,
        status: "missing",
        reason: `No reusable ${req.label} found in your Document Vault. Upload it to prepare this application.`,
        matchedDocument: null,
        acceptedFormats: req.acceptedFormats,
        maxSizeMb: req.maxSizeMb,
      });
      continue;
    }

    if (isDocumentExpired(best.expiryDate, referenceDateIso)) {
      items.push({
        requirementId: req.id,
        docTypeKey: req.docTypeKey,
        label: req.label,
        mandatory: req.mandatory,
        helperText: req.helperText,
        status: "expired",
        reason: `Vault document "${best.fileName}" expired on ${best.expiryDate}. Upload an updated certificate before applying.`,
        matchedDocument: best,
        acceptedFormats: req.acceptedFormats,
        maxSizeMb: req.maxSizeMb,
      });
      continue;
    }

    if (
      best.verificationStatus !== "confirmed" ||
      (req.sensitiveIdentity && best.providerScope !== "general_verified" && best.opportunityId !== opportunity.id && !best.confirmedAt)
    ) {
      items.push({
        requirementId: req.id,
        docTypeKey: req.docTypeKey,
        label: req.label,
        mandatory: req.mandatory,
        helperText: req.helperText,
        status: "needs_verification",
        reason:
          best.verificationStatus === "rejected"
            ? `"${best.fileName}" was marked invalid. Review or replace it before reuse.`
            : `"${best.fileName}" has unconfirmed extracted details — verify & confirm in your Document Vault before attaching.`,
        matchedDocument: best,
        acceptedFormats: req.acceptedFormats,
        maxSizeMb: req.maxSizeMb,
      });
      continue;
    }

    items.push({
      requirementId: req.id,
      docTypeKey: req.docTypeKey,
      label: req.label,
      mandatory: req.mandatory,
      helperText: req.helperText,
      status: "available",
      reason: req.sensitiveIdentity
        ? `Confirmed document "${best.fileName}" is ready for reuse only if you explicitly approve attaching it for ${opportunity.organization}.`
        : `Confirmed document "${best.fileName}" matches and is ready for one-click attachment.`,
      matchedDocument: best,
      acceptedFormats: req.acceptedFormats,
      maxSizeMb: req.maxSizeMb,
    });
  }

  return {
    opportunityId: opportunity.id,
    availableCount: items.filter((i) => i.status === "available").length,
    missingCount: items.filter((i) => i.status === "missing").length,
    expiredCount: items.filter((i) => i.status === "expired").length,
    needsVerificationCount: items.filter(
      (i) => i.status === "needs_verification"
    ).length,
    items,
  };
}

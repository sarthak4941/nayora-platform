import zlib from "node:zlib";
import { GoogleGenAI } from "@google/genai";
import type { DocumentExtractedFields } from "../types/index.ts";
import { INDIAN_STATES_AND_UTS } from "./india-data.ts";

/**
 * Extracts raw readable ASCII/UTF-8 text snippets from a PDF buffer
 * (including bounded FlateDecode streams) without external native binaries.
 */
export function extractTextFromPdfBuffer(buffer: Buffer): string {
  const chunks: string[] = [];
  const latin = buffer.toString("latin1");

  // Extract uncompressed PDF text operators (...) Tj / TJ
  const litRegex = /\(([^()\\]{2,200})\)\s*(?:Tj|'|")/g;
  let match: RegExpExecArray | null;
  while ((match = litRegex.exec(latin)) !== null && chunks.length < 400) {
    const cleaned = match[1].replace(/[^\x20-\x7E\n]/g, " ").trim();
    if (cleaned.length >= 2) chunks.push(cleaned);
  }

  // Also scan compressed FlateDecode streams safely (capped for DoS safety)
  let searchIdx = 0;
  let streamsScanned = 0;
  while (streamsScanned < 12) {
    const streamPos = latin.indexOf("stream", searchIdx);
    if (streamPos === -1) break;
    const endPos = latin.indexOf("endstream", streamPos + 6);
    if (endPos === -1) break;
    searchIdx = endPos + 9;
    streamsScanned++;

    const headerSlice = latin.slice(Math.max(0, streamPos - 220), streamPos);
    if (!headerSlice.includes("FlateDecode")) continue;

    let startOffset = streamPos + 6;
    if (buffer[startOffset] === 0x0d && buffer[startOffset + 1] === 0x0a) {
      startOffset += 2;
    } else if (
      buffer[startOffset] === 0x0a ||
      buffer[startOffset] === 0x0d
    ) {
      startOffset += 1;
    }
    const compressedSlice = buffer.subarray(startOffset, endPos);
    if (compressedSlice.length === 0 || compressedSlice.length > 1024 * 1024) {
      continue;
    }
    try {
      const inflated = zlib.inflateSync(compressedSlice, {
        maxOutputLength: 512 * 1024,
      });
      const text = inflated.toString("latin1");
      let m2: RegExpExecArray | null;
      const innerLit = /\(([^()\\]{2,200})\)\s*(?:Tj|'|")/g;
      while ((m2 = innerLit.exec(text)) !== null && chunks.length < 600) {
        const cleaned = m2[1].replace(/[^\x20-\x7E\n]/g, " ").trim();
        if (cleaned.length >= 2) chunks.push(cleaned);
      }
      // Fallback: printable phrases inside inflated stream
      const plainWords = text.match(/[A-Za-z][A-Za-z0-9.,:/@%₹\- ]{4,80}/g);
      if (plainWords && chunks.length < 600) {
        chunks.push(...plainWords.slice(0, 60));
      }
    } catch {
      // Ignore corrupt or non-zlib PDF stream
    }
  }

  // Fallback raw printable phrases if PDF stored plaintext without Tj operators
  if (chunks.length < 5) {
    const rawMatches = latin.match(/[A-Za-z][A-Za-z0-9.,:/@%₹\- ]{5,80}/g);
    if (rawMatches) {
      chunks.push(
        ...rawMatches
          .filter(
            (s) =>
              !/^(PDF-|obj|endobj|xref|trailer|startxref|FlateDecode|Type\s)/i.test(
                s.trim()
              )
          )
          .slice(0, 80)
      );
    }
  }

  return chunks.join("\n").slice(0, 12000);
}

function normalizeCandidateDate(raw: string): string | undefined {
  const iso = raw.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const m = iso[2].padStart(2, "0");
    const d = iso[3].padStart(2, "0");
    return `${iso[1]}-${m}-${d}`;
  }
  const dmy = raw.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const d = dmy[1].padStart(2, "0");
    const m = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${m}-${d}`;
  }
  return undefined;
}

export function parseStructuredFieldsFromText(
  text: string,
  fileName: string
): DocumentExtractedFields {
  const fields: DocumentExtractedFields = {
    extractionMethod: text.trim().length >= 10 ? "pdf_text" : "filename_metadata",
    confidenceNote:
      "Preliminary extraction only — review, edit, and explicitly confirm before saving or reusing.",
  };

  const combined = `${text}\n${fileName.replace(/[_-]+/g, " ")}`;

  const nameMatch = combined.match(
    /(?:Candidate Name|Student Name|Applicant Name|Name)\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,60})/i
  );
  if (nameMatch) {
    fields.fullName = nameMatch[1].trim();
  }

  const instMatch = combined.match(
    /(?:Institution|University|College|School|Institute)\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9 ,.&()\-]{3,90})/i
  );
  if (instMatch) {
    fields.institution = instMatch[1].trim();
  }

  const cgpaMatch = combined.match(
    /(?:CGPA|GPA|SGPA)\s*[:\-]?\s*(\d{1,2}(?:\.\d{1,2})?)/i
  );
  const pctMatch = combined.match(
    /(?:Percentage|Marks|Score|Aggregate)\s*[:\-]?\s*(\d{2,3}(?:\.\d{1,2})?)\s*%?/i
  );
  if (cgpaMatch) {
    fields.scoreOrPercent = `CGPA ${cgpaMatch[1]}`;
  } else if (pctMatch) {
    fields.scoreOrPercent = `${pctMatch[1]}%`;
  }

  const incomeMatch = combined.match(
    /(?:Annual(?: Family)? Income|Family Income|Income)\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]{4,12})/i
  );
  if (incomeMatch) {
    const parsed = Number(incomeMatch[1].replace(/,/g, ""));
    if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 100000000) {
      fields.annualIncomeInr = parsed;
    }
  }

  const lowerCombined = combined.toLowerCase();
  for (const state of INDIAN_STATES_AND_UTS) {
    if (state === "Pan-India") continue;
    const baseState = state.split(" (")[0].toLowerCase();
    if (lowerCombined.includes(baseState)) {
      fields.stateRegion = state;
      break;
    }
  }

  const certMatch = combined.match(
    /(?:Certificate No\.?|Cert\.?\s*No\.?|Reference No\.?|Ref\.?\s*No\.?|Serial No\.?)\s*[:\-#]?\s*([A-Z0-9\/-]{4,36})/i
  );
  if (certMatch) {
    fields.certificateNumber = certMatch[1].trim();
  }

  const expMatch = combined.match(
    /(?:Valid Upto|Valid Till|Expiry Date|Expires On|Valid Until)\s*[:\-]?\s*(\d{1,4}[-/]\d{1,2}[-/]\d{1,4})/i
  );
  if (expMatch) {
    const norm = normalizeCandidateDate(expMatch[1]);
    if (norm) fields.expiryDate = norm;
  }

  const issueMatch = combined.match(
    /(?:Date of Issue|Issued On|Issue Date)\s*[:\-]?\s*(\d{1,4}[-/]\d{1,2}[-/]\d{1,4})/i
  );
  if (issueMatch) {
    const norm = normalizeCandidateDate(issueMatch[1]);
    if (norm) fields.issueDate = norm;
  }

  return fields;
}

/**
 * Extracts student-reviewable metadata fields from an uploaded PDF or image.
 * Uses local PDF text parsing first and optionally Gemini multimodal extraction
 * when GEMINI_API_KEY is configured and local text is unavailable (e.g. image scans).
 */
export async function extractDocumentFields(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  docTypeKey: string;
}): Promise<DocumentExtractedFields> {
  const { buffer, mimeType, fileName, docTypeKey } = params;

  let extractedText = "";
  if (mimeType === "application/pdf") {
    extractedText = extractTextFromPdfBuffer(buffer);
  }

  const parsed = parseStructuredFieldsFromText(extractedText, fileName);

  // If sparse extraction and live Gemini API key is configured, run safe multimodal extraction
  const hasUsefulField = Boolean(
    parsed.fullName ||
      parsed.institution ||
      parsed.scoreOrPercent ||
      parsed.annualIncomeInr ||
      parsed.certificateNumber ||
      parsed.expiryDate
  );

  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();

  if (
    !hasUsefulField &&
    geminiKey &&
    process.env.NAYORA_DISABLE_GEMINI_OCR !== "1" &&
    buffer.byteLength <= 4 * 1024 * 1024
  ) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const model =
        process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: buffer.toString("base64"),
                },
              },
              {
                text: `Extract non-Aadhaar student document metadata for a document labeled "${docTypeKey}" (${fileName}). Return JSON ONLY with keys: fullName, institution, scoreOrPercent, annualIncomeInr (number or null), stateRegion, certificateNumber, issueDate (YYYY-MM-DD or null), expiryDate (YYYY-MM-DD or null). Never invent values; omit or set null if unclear.`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 500,
          abortSignal: AbortSignal.timeout(10000),
        },
      });

      const rawJson = response.text?.trim();
      if (rawJson) {
        const obj = JSON.parse(rawJson) as Record<string, unknown>;
        return {
          fullName: typeof obj.fullName === "string" ? obj.fullName.trim() : undefined,
          institution:
            typeof obj.institution === "string" ? obj.institution.trim() : undefined,
          scoreOrPercent:
            typeof obj.scoreOrPercent === "string"
              ? obj.scoreOrPercent.trim()
              : undefined,
          annualIncomeInr:
            typeof obj.annualIncomeInr === "number" &&
            Number.isFinite(obj.annualIncomeInr)
              ? obj.annualIncomeInr
              : undefined,
          stateRegion:
            typeof obj.stateRegion === "string" ? obj.stateRegion.trim() : undefined,
          certificateNumber:
            typeof obj.certificateNumber === "string"
              ? obj.certificateNumber.trim()
              : undefined,
          issueDate:
            typeof obj.issueDate === "string" ? obj.issueDate.trim() : undefined,
          expiryDate:
            typeof obj.expiryDate === "string" ? obj.expiryDate.trim() : undefined,
          extractionMethod: "gemini_vision",
          confidenceNote:
            "AI-extracted draft fields — student confirmation is required before treating as verified.",
        };
      }
    } catch {
      // Safe fallback to local metadata without failing document upload
    }
  }

  return parsed;
}

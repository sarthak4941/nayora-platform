import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type PrivateStorageProvider =
  | "local_encrypted"
  | "db_encrypted"
  | "vercel_blob_encrypted";

function getEncryptionKey(): Buffer {
  const explicitKey = process.env.NAYORA_FILE_ENCRYPTION_KEY?.trim();
  if (explicitKey) {
    return crypto.createHash("sha256").update(explicitKey).digest();
  }
  const sessionSecret =
    process.env.SESSION_SECRET?.trim() ||
    `${process.cwd()}::nayora-local-dev-encryption-key`;
  return crypto.createHash("sha256").update(`doc-vault::${sessionSecret}`).digest();
}

export function isEncryptionKeyConfigured(): boolean {
  return Boolean(
    process.env.NAYORA_FILE_ENCRYPTION_KEY?.trim() ||
      (process.env.SESSION_SECRET?.trim() &&
        process.env.SESSION_SECRET.trim().length >= 16)
  );
}

export function isVercelBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function getObjectStorageStatus(): {
  provider: PrivateStorageProvider;
  encryptedAtRest: boolean;
  publicAccessDisabled: boolean;
  vercelBlobConfigured: boolean;
  dedicatedEncryptionKeyConfigured: boolean;
} {
  return {
    provider: isVercelBlobConfigured()
      ? "vercel_blob_encrypted"
      : "local_encrypted",
    encryptedAtRest: true,
    publicAccessDisabled: true,
    vercelBlobConfigured: isVercelBlobConfigured(),
    dedicatedEncryptionKeyConfigured: Boolean(
      process.env.NAYORA_FILE_ENCRYPTION_KEY?.trim()
    ),
  };
}

export function encryptPrivateBuffer(plain: Buffer): {
  ciphertext: Buffer;
  ivHex: string;
  tagHex: string;
  checksumSha256: string;
} {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  const checksumSha256 = crypto.createHash("sha256").update(plain).digest("hex");
  return {
    ciphertext,
    ivHex: iv.toString("hex"),
    tagHex: tag.toString("hex"),
    checksumSha256,
  };
}

export function decryptPrivateBuffer(
  ciphertext: Buffer,
  ivHex: string,
  tagHex: string
): Buffer {
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Optionally mirrors encrypted document ciphertext to Vercel Blob when BLOB_READ_WRITE_TOKEN
 * is configured on Vercel, returning the remote blob URL (always encrypted client-side before upload).
 */
export async function uploadEncryptedToVercelBlob(
  storageKey: string,
  ciphertext: Buffer
): Promise<string | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return null;

  const cleanKey = `private-vault/${storageKey.replace(/^\/+/, "")}.enc`;
  const endpoint = `https://blob.vercel-storage.com/${encodeURI(cleanKey)}`;
  const res = await fetch(endpoint, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "x-api-version": "7",
    },
    body: new Uint8Array(ciphertext),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Vercel Blob upload failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { url?: string };
  return data.url || null;
}

export async function downloadEncryptedFromVercelBlob(
  blobUrl: string
): Promise<Buffer | null> {
  if (!blobUrl) return null;
  const headers: Record<string, string> = {};
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(blobUrl, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

export async function deleteFromVercelBlob(blobUrl: string): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token || !blobUrl) return;
  await fetch("https://blob.vercel-storage.com/delete", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "x-api-version": "7",
    },
    body: JSON.stringify({ urls: [blobUrl] }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => {});
}

export function writeEncryptedFileLocal(fullPath: string, ciphertext: Buffer): void {
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(fullPath, ciphertext);
}

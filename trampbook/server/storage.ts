/**
 * Storage Module — S3-compatible file storage.
 *
 * Uses AWS S3 (or any S3-compatible endpoint) when credentials are configured.
 * Falls back to local disk storage under ./uploads/ for development.
 */
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join, dirname } from "path";

const S3_BUCKET = process.env.S3_BUCKET || process.env.AWS_S3_BUCKET || "";
const S3_REGION = process.env.AWS_REGION || process.env.S3_REGION || "us-east-1";
const S3_ENDPOINT = process.env.S3_ENDPOINT || process.env.AWS_S3_ENDPOINT || undefined;
const S3_PUBLIC_URL = process.env.S3_PUBLIC_URL || ""; // base URL for public access

let _s3Client: S3Client | null = null;

function getS3Client(): S3Client | null {
  if (!S3_BUCKET) return null;
  if (!_s3Client) {
    _s3Client = new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
    });
  }
  return _s3Client;
}

/**
 * Upload a file to storage and return its public URL.
 *
 * @param key - Storage key (e.g. "credentials/123/photo.jpg")
 * @param buffer - File content as a Buffer
 * @param mimeType - MIME type (e.g. "image/jpeg")
 * @returns { url } — publicly accessible URL for the uploaded file
 */
export async function storagePut(
  key: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ url: string }> {
  const client = getS3Client();

  if (client && S3_BUCKET) {
    // --- S3 path ---
    await client.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
      })
    );

    // Build public URL
    const url = S3_PUBLIC_URL
      ? `${S3_PUBLIC_URL.replace(/\/$/, "")}/${key}`
      : `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;

    return { url };
  }

  // --- Local fallback (development) ---
  const localDir = join(process.cwd(), "uploads");
  const filePath = join(localDir, key);
  const dir = dirname(filePath);

  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  writeFileSync(filePath, buffer);

  // Return a relative URL that the dev server can serve
  return { url: `/uploads/${key}` };
}

/**
 * Generate a presigned download URL for a stored file (S3 only).
 */
export async function storageGetSignedUrl(
  key: string,
  expiresIn = 3600
): Promise<string | null> {
  const client = getS3Client();
  if (!client || !S3_BUCKET) return null;

  const command = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
  });

  return getSignedUrl(client, command, { expiresIn });
}

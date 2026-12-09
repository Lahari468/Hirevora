import path from "path";
import fs from "fs/promises";
import { createReadStream } from "fs";
import { Readable } from "stream";
import { fileURLToPath } from "url";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { env } from "../config/env.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/resumes");
const RESUME_URL_PREFIX = "/uploads/resumes/";
const S3_URL_PREFIX = "s3://resumes/";
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export interface StoredFileStream {
  stream: Readable;
  contentLength?: number;
}

export interface StorageProvider {
  save(resumeId: string, buffer: Buffer): Promise<string>;
  getStream(fileUrl: string): Promise<StoredFileStream | null>;
  delete(fileUrl: string): Promise<void>;
}

const sanitizeResumeId = (resumeId: string): string => {
  const safeId = path.basename(resumeId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) {
    throw new Error("Invalid resume identifier");
  }
  return safeId;
};

/**
 * Resolve a stored local resume fileUrl to a canonical path strictly inside UPLOADS_DIR.
 * Returns null if the URL is not a valid local resume path or attempts traversal.
 */
export const resolveSafeResumePath = (fileUrl: string): string | null => {
  if (!fileUrl || !fileUrl.startsWith(RESUME_URL_PREFIX)) {
    return null;
  }

  const relativePart = fileUrl.slice(RESUME_URL_PREFIX.length);
  if (
    !relativePart ||
    relativePart.includes("/") ||
    relativePart.includes("\\") ||
    relativePart.includes("..") ||
    path.basename(relativePart) !== relativePart
  ) {
    return null;
  }

  const resolved = path.resolve(UPLOADS_DIR, relativePart);
  if (!resolved.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
    return null;
  }

  return resolved;
};

/**
 * Resolve a stored private S3/R2 URI (s3://resumes/<filename>) to a safe object key.
 */
export const resolveSafeS3Key = (fileUrl: string): string | null => {
  if (!fileUrl || !fileUrl.startsWith(S3_URL_PREFIX)) {
    return null;
  }

  const relativePart = fileUrl.slice(S3_URL_PREFIX.length);
  if (
    !relativePart ||
    relativePart.includes("/") ||
    relativePart.includes("\\") ||
    relativePart.includes("..") ||
    path.basename(relativePart) !== relativePart
  ) {
    return null;
  }

  return `resumes/${relativePart}`;
};

export class LocalStorageProvider implements StorageProvider {
  async save(resumeId: string, buffer: Buffer): Promise<string> {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    const fileName = `${sanitizeResumeId(resumeId)}.pdf`;
    const filePath = path.resolve(UPLOADS_DIR, fileName);
    if (!filePath.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
      throw new Error("Invalid resume storage path");
    }

    await fs.writeFile(filePath, buffer);
    return `${RESUME_URL_PREFIX}${fileName}`;
  }

  async getStream(fileUrl: string): Promise<StoredFileStream | null> {
    const safePath = resolveSafeResumePath(fileUrl);
    if (!safePath) {
      return null;
    }

    try {
      const stat = await fs.stat(safePath);
      if (!stat.isFile()) {
        return null;
      }
      return {
        stream: createReadStream(safePath),
        contentLength: stat.size,
      };
    } catch {
      return null;
    }
  }

  async delete(fileUrl: string): Promise<void> {
    try {
      const filePath = resolveSafeResumePath(fileUrl);
      if (!filePath) {
        return;
      }
      await fs.unlink(filePath);
    } catch (err) {
      console.error("Failed to delete local resume file:", err);
    }
  }
}

export class S3StorageProvider implements StorageProvider {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string
  ) {}

  async save(resumeId: string, buffer: Buffer): Promise<string> {
    const fileName = `${sanitizeResumeId(resumeId)}.pdf`;
    const key = `resumes/${fileName}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: "application/pdf",
      })
    );

    return `${S3_URL_PREFIX}${fileName}`;
  }

  async getStream(fileUrl: string): Promise<StoredFileStream | null> {
    const key = resolveSafeS3Key(fileUrl);
    if (!key) {
      return null;
    }

    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );

      if (!res.Body) {
        return null;
      }

      const stream =
        res.Body instanceof Readable
          ? res.Body
          : Readable.fromWeb(res.Body.transformToWebStream() as never);

      return {
        stream,
        contentLength: res.ContentLength,
      };
    } catch {
      return null;
    }
  }

  async delete(fileUrl: string): Promise<void> {
    const key = resolveSafeS3Key(fileUrl);
    if (!key) {
      return;
    }

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
    } catch (err) {
      console.error("Failed to delete S3/R2 resume object:", err);
    }
  }
}

const localProvider = new LocalStorageProvider();
let cachedS3Provider: S3StorageProvider | null = null;

const getS3Provider = (): S3StorageProvider | null => {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    return null;
  }

  if (!cachedS3Provider) {
    const client = new S3Client({
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
    cachedS3Provider = new S3StorageProvider(client, env.S3_BUCKET);
  }

  return cachedS3Provider;
};

const getActiveProvider = (): StorageProvider => {
  if (env.STORAGE_PROVIDER === "s3") {
    const s3 = getS3Provider();
    if (!s3) {
      throw new Error("S3 storage provider is selected but not configured");
    }
    return s3;
  }
  return localProvider;
};

const getProviderForFileUrl = (fileUrl: string): StorageProvider | null => {
  if (fileUrl.startsWith(S3_URL_PREFIX)) {
    return getS3Provider();
  }
  if (fileUrl.startsWith(RESUME_URL_PREFIX)) {
    return localProvider;
  }
  return null;
};

/**
 * Save resume file using the active storage provider (local or S3/R2).
 */
export const saveResumeFile = async (
  resumeId: string,
  buffer: Buffer,
  _originalName: string
): Promise<string> => {
  return getActiveProvider().save(resumeId, buffer);
};

/**
 * Open a readable stream for an existing resume file.
 */
export const getResumeFileStream = async (
  fileUrl: string
): Promise<StoredFileStream | null> => {
  const provider = getProviderForFileUrl(fileUrl);
  if (!provider) {
    return null;
  }
  return provider.getStream(fileUrl);
};

/**
 * Delete resume file from its corresponding storage provider.
 */
export const deleteResumeFile = async (fileUrl: string): Promise<void> => {
  const provider = getProviderForFileUrl(fileUrl);
  if (!provider) {
    return;
  }
  await provider.delete(fileUrl);
};

/**
 * Validate uploaded resume file
 */
export const validateResumeFile = (
  file: Express.Multer.File | undefined
): string => {
  if (!file) {
    return "No file provided";
  }

  if (file.mimetype !== "application/pdf") {
    return "File must be a PDF";
  }

  if (file.size > MAX_FILE_SIZE) {
    return `File size must not exceed ${MAX_FILE_SIZE / (1024 * 1024)}MB`;
  }

  return "";
};

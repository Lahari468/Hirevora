import { describe, it, expect, vi } from "vitest";
import path from "path";
import { Readable } from "stream";
import type { S3Client } from "@aws-sdk/client-s3";
import {
  resolveSafeResumePath,
  resolveSafeS3Key,
  S3StorageProvider,
} from "./fileStorage.js";

describe("fileStorage.resolveSafeResumePath — path traversal protection", () => {
  it("resolves a valid resume filename inside uploads/resumes", () => {
    const resolved = resolveSafeResumePath("/uploads/resumes/abc-123.pdf");
    expect(resolved).not.toBeNull();
    expect(resolved!.endsWith(path.join("uploads", "resumes", "abc-123.pdf"))).toBe(
      true
    );
  });

  it("rejects directory traversal attempts", () => {
    expect(resolveSafeResumePath("/uploads/resumes/../secret.pdf")).toBeNull();
    expect(resolveSafeResumePath("/uploads/resumes/../../.env")).toBeNull();
    expect(resolveSafeResumePath("/uploads/resumes/sub/file.pdf")).toBeNull();
    expect(resolveSafeResumePath("/uploads/resumes/..\\secret.pdf")).toBeNull();
  });

  it("rejects external or non-resume URLs", () => {
    expect(resolveSafeResumePath("https://cloudinary.demo/alice_resume")).toBeNull();
    expect(resolveSafeResumePath("/etc/passwd")).toBeNull();
    expect(resolveSafeResumePath("")).toBeNull();
  });
});

describe("fileStorage.resolveSafeS3Key — S3/R2 key protection", () => {
  it("resolves valid s3://resumes/<file> URIs", () => {
    expect(resolveSafeS3Key("s3://resumes/123.pdf")).toBe("resumes/123.pdf");
  });

  it("rejects traversal and non-resume S3 URIs", () => {
    expect(resolveSafeS3Key("s3://resumes/../secret.pdf")).toBeNull();
    expect(resolveSafeS3Key("s3://resumes/nested/file.pdf")).toBeNull();
    expect(resolveSafeS3Key("https://bucket.s3.amazonaws.com/123.pdf")).toBeNull();
  });
});

describe("S3StorageProvider — private object upload/stream/delete", () => {
  it("uploads private PDF object and returns internal s3:// URI", async () => {
    const send = vi.fn().mockResolvedValue({});
    const provider = new S3StorageProvider(
      { send } as unknown as S3Client,
      "hirevora-private"
    );

    const fileUrl = await provider.save("resume-1", Buffer.from("%PDF-1.4"));
    expect(fileUrl).toBe("s3://resumes/resume-1.pdf");
    expect(send).toHaveBeenCalledOnce();
  });

  it("streams an existing object from S3/R2", async () => {
    const bodyStream = Readable.from([Buffer.from("%PDF-1.4")]);
    const send = vi.fn().mockResolvedValue({
      Body: bodyStream,
      ContentLength: 8,
    });
    const provider = new S3StorageProvider(
      { send } as unknown as S3Client,
      "hirevora-private"
    );

    const result = await provider.getStream("s3://resumes/resume-1.pdf");
    expect(result).not.toBeNull();
    expect(result!.contentLength).toBe(8);
  });

  it("deletes an object from S3/R2", async () => {
    const send = vi.fn().mockResolvedValue({});
    const provider = new S3StorageProvider(
      { send } as unknown as S3Client,
      "hirevora-private"
    );

    await provider.delete("s3://resumes/resume-1.pdf");
    expect(send).toHaveBeenCalledOnce();
  });
});

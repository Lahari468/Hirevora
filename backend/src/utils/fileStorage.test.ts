import { describe, it, expect } from "vitest";
import path from "path";
import { resolveSafeResumePath } from "./fileStorage.js";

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

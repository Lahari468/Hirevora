import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { errorHandler } from "./errorHandler.js";

describe("production error logging", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs useful error codes while redacting database URLs and preserving a generic response", () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;
    const error = Object.assign(
      new Error("Can't reach database at postgresql://user:private-pass@db.example.com:5432/hirevora"),
      { code: "P1001" }
    );

    errorHandler(
      error,
      { method: "POST", path: "/api/auth/login" } as Request,
      response,
      vi.fn()
    );

    expect(logSpy).toHaveBeenCalledWith("[request-error]", {
      method: "POST",
      path: "/api/auth/login",
      name: "Error",
      code: "P1001",
      message: "Can't reach database at [redacted database URL]",
    });
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Internal server error" })
    );
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain("private-pass");
  });
});

import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "./apiUrl.js";
import { PRODUCTION_API_TIMEOUT_FLOOR_MS, resolveApiTimeout } from "./apiTimeout.js";

describe("API build configuration", () => {
  it("uses the configured production API URL", () => {
    expect(resolveApiBaseUrl("production", "https://hirevora.onrender.com/")).toBe(
      "https://hirevora.onrender.com"
    );
  });

  it("fails a production build when VITE_API_URL is missing", () => {
    expect(() => resolveApiBaseUrl("production")).toThrow(/VITE_API_URL must be set/);
  });

  it("rejects localhost as a production API URL", () => {
    expect(() => resolveApiBaseUrl("production", "http://localhost:5000")).toThrow(
      /cannot point to localhost/
    );
  });

  it("accepts the explicit local development API URL", () => {
    expect(resolveApiBaseUrl("development", "http://localhost:5000")).toBe(
      "http://localhost:5000"
    );
  });

  it("validates the optional timeout", () => {
    expect(resolveApiTimeout("30000", "development")).toBe(30000);
    expect(() => resolveApiTimeout("not-a-number")).toThrow(/positive integer/);
  });

  it("keeps production API requests alive through a Render free-instance cold start", () => {
    expect(resolveApiTimeout("3000", "production")).toBe(PRODUCTION_API_TIMEOUT_FLOOR_MS);
    expect(resolveApiTimeout("30000", "production")).toBe(PRODUCTION_API_TIMEOUT_FLOOR_MS);
    expect(resolveApiTimeout("90000", "production")).toBe(90000);
  });
});

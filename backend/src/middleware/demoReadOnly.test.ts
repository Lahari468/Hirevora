import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { demoReadOnly } from "./demoReadOnly.js";
import { generateAccessToken } from "../utils/jwt.js";

function run(method: string, path: string, demoNamespace?: string) {
  const req = {
    method,
    path,
    headers: {
      authorization: `Bearer ${generateAccessToken(
        "00000000-0000-4000-8000-000000000001",
        "CANDIDATE",
        demoNamespace
      )}`,
    },
  } as Request;
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const res = { status } as unknown as Response;
  const next = vi.fn() as NextFunction;
  demoReadOnly(req, res, next);
  return { status, json, next };
}

describe("demoReadOnly", () => {
  it("blocks POST, PUT, PATCH, and DELETE mutations for demo tokens", () => {
    for (const [method, path] of [
      ["POST", "/applications"],
      ["POST", "/assistant/chat"],
      ["PATCH", "/candidates/me"],
      ["PUT", "/jobs/00000000-0000-4000-8000-000000000002"],
      ["DELETE", "/jobs/00000000-0000-4000-8000-000000000002"],
    ] as const) {
      const result = run(method, path, "hirevora-public-demo-v1");
      expect(result.status).toHaveBeenCalledWith(403);
      expect(result.next).not.toHaveBeenCalled();
    }
  });

  it("allows demo-session maintenance and safe reads, and never blocks non-demo tokens", () => {
    const session = run("POST", "/auth/demo-session", "hirevora-public-demo-v1");
    const refresh = run("POST", "/auth/refresh", "hirevora-public-demo-v1");
    const logout = run("POST", "/auth/logout", "hirevora-public-demo-v1");
    const read = run("GET", "/jobs", "hirevora-public-demo-v1");
    const realMutation = run("PATCH", "/candidates/me");

    expect(session.next).toHaveBeenCalledOnce();
    expect(refresh.next).toHaveBeenCalledOnce();
    expect(logout.next).toHaveBeenCalledOnce();
    expect(read.next).toHaveBeenCalledOnce();
    expect(realMutation.next).toHaveBeenCalledOnce();
  });
});

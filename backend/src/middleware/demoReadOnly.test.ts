import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { demoReadOnly } from "./demoReadOnly.js";
import { generateAccessToken } from "../utils/jwt.js";

function run(method: string, path: string) {
  const req = {
    method,
    path,
    headers: {
      authorization: `Bearer ${generateAccessToken(
        "00000000-0000-4000-8000-000000000001",
        "CANDIDATE",
        "hirevora-public-demo-v1"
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
  it("blocks data mutations for demo tokens", () => {
    const result = run("DELETE", "/jobs/00000000-0000-4000-8000-000000000002");
    expect(result.status).toHaveBeenCalledWith(403);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("allows demo-session maintenance and safe reads", () => {
    const session = run("POST", "/auth/demo-session");
    const read = run("GET", "/jobs");
    expect(session.next).toHaveBeenCalledOnce();
    expect(read.next).toHaveBeenCalledOnce();
  });
});

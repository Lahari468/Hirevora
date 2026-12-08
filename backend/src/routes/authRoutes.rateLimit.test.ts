import { describe, it, expect, vi, beforeAll } from "vitest";
import request from "supertest";
import { CONSTANTS } from "../config/constants.js";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    user: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

describe("authRoutes — dedicated login and register rate limiting (Phase 26)", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    const { createApp } = await import("../app.js");
    app = createApp();
  });

  it("rate-limits excessive POST /api/auth/login attempts with 429", async () => {
    for (let i = 0; i < CONSTANTS.AUTH_LOGIN_MAX_REQUESTS; i++) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "user@example.com", password: "wrong" });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "wrong" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
    expect(blocked.body.error?.code).toBe("TOO_MANY_REQUESTS");
  });

  it("rate-limits excessive POST /api/auth/register attempts with 429", async () => {
    for (let i = 0; i < CONSTANTS.AUTH_REGISTER_MAX_REQUESTS; i++) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ email: "bad", password: "short" });
      expect(res.status).toBe(400);
    }

    const blocked = await request(app)
      .post("/api/auth/register")
      .send({ email: "bad", password: "short" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
    expect(blocked.body.error?.code).toBe("TOO_MANY_REQUESTS");
  });
});

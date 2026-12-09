import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../utils/prismaClient.js", () => ({
  prisma: {
    offer: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("./notificationService.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "../utils/prismaClient.js";
import { acceptOffer, rejectOffer, withdrawOffer } from "./offerService.js";
import { AuthorizationError, ConflictError } from "../types/index.js";

function mockFn<T extends (...args: never[]) => unknown>(fn: T) {
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const CANDIDATE_USER_ID = "cand-user-1";
const RECRUITER_USER_ID = "rec-user-1";

function buildMockOffer(overrides: Record<string, unknown> = {}) {
  return {
    id: "offer-1",
    applicationId: "app-1",
    createdBy: RECRUITER_USER_ID,
    salary: null,
    startDate: null,
    expiryDate: new Date(Date.now() + 86_400_000),
    notes: null,
    status: "PENDING",
    acceptedAt: null,
    rejectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    application: {
      id: "app-1",
      status: "OFFER",
      candidate: { user: { id: CANDIDATE_USER_ID } },
    },
    creator: { id: RECRUITER_USER_ID },
    ...overrides,
  };
}

describe("offerService — expiry, transactions, and status history integrity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects accepting an expired offer, marks it EXPIRED, and skips transaction", async () => {
    mockFn(prisma.offer.findUnique).mockResolvedValueOnce(
      buildMockOffer({ expiryDate: new Date(Date.now() - 60_000) })
    );
    mockFn(prisma.offer.update).mockResolvedValueOnce({});

    await expect(acceptOffer("offer-1", CANDIDATE_USER_ID)).rejects.toThrow(
      ConflictError
    );

    expect(prisma.offer.update).toHaveBeenCalledWith({
      where: { id: "offer-1" },
      data: { status: "EXPIRED" },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("accepts a valid PENDING offer atomically with ApplicationStatusHistory and AuditLog", async () => {
    const mockOffer = buildMockOffer();
    mockFn(prisma.offer.findUnique).mockResolvedValueOnce(mockOffer);

    const txOfferUpdate = vi.fn().mockResolvedValue({ ...mockOffer, status: "ACCEPTED" });
    const txAppUpdate = vi.fn().mockResolvedValue({});
    const txHistoryCreate = vi.fn().mockResolvedValue({});
    const txAuditCreate = vi.fn().mockResolvedValue({});

    mockFn(prisma.$transaction).mockImplementationOnce(async (fn: (tx: unknown) => unknown) =>
      fn({
        offer: { update: txOfferUpdate },
        application: { update: txAppUpdate },
        applicationStatusHistory: { create: txHistoryCreate },
        auditLog: { create: txAuditCreate },
      })
    );

    const result = await acceptOffer("offer-1", CANDIDATE_USER_ID);

    expect(result.status).toBe("ACCEPTED");
    expect(txAppUpdate).toHaveBeenCalledWith({
      where: { id: "app-1" },
      data: { status: "HIRED" },
    });
    expect(txHistoryCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        applicationId: "app-1",
        oldStatus: "OFFER",
        newStatus: "HIRED",
        changedBy: CANDIDATE_USER_ID,
      }),
    });
    expect(txAuditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: CANDIDATE_USER_ID,
        action: "APPLICATION_STATUS_CHANGED",
        entityType: "Application",
        entityId: "app-1",
      }),
    });
  });

  it("rejects an offer atomically with REJECTED status, history, and audit log", async () => {
    const mockOffer = buildMockOffer();
    mockFn(prisma.offer.findUnique).mockResolvedValueOnce(mockOffer);

    const txOfferUpdate = vi.fn().mockResolvedValue({ ...mockOffer, status: "REJECTED" });
    const txAppUpdate = vi.fn().mockResolvedValue({});
    const txHistoryCreate = vi.fn().mockResolvedValue({});
    const txAuditCreate = vi.fn().mockResolvedValue({});

    mockFn(prisma.$transaction).mockImplementationOnce(async (fn: (tx: unknown) => unknown) =>
      fn({
        offer: { update: txOfferUpdate },
        application: { update: txAppUpdate },
        applicationStatusHistory: { create: txHistoryCreate },
        auditLog: { create: txAuditCreate },
      })
    );

    const result = await rejectOffer("offer-1", CANDIDATE_USER_ID);

    expect(result.status).toBe("REJECTED");
    expect(txAppUpdate).toHaveBeenCalledWith({
      where: { id: "app-1" },
      data: { status: "REJECTED" },
    });
    expect(txHistoryCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        oldStatus: "OFFER",
        newStatus: "REJECTED",
        changedBy: CANDIDATE_USER_ID,
      }),
    });
    expect(txAuditCreate).toHaveBeenCalledOnce();
  });

  it("allows the owning recruiter to withdraw a PENDING offer and blocks non-owners", async () => {
    mockFn(prisma.offer.findUnique).mockResolvedValueOnce(buildMockOffer());
    await expect(withdrawOffer("offer-1", "other-recruiter")).rejects.toThrow(
      AuthorizationError
    );

    const mockOffer = buildMockOffer();
    mockFn(prisma.offer.findUnique).mockResolvedValueOnce(mockOffer);
    mockFn(prisma.offer.update).mockResolvedValueOnce({ ...mockOffer, status: "WITHDRAWN" });

    const withdrawn = await withdrawOffer("offer-1", RECRUITER_USER_ID);
    expect(withdrawn.status).toBe("WITHDRAWN");
  });
});

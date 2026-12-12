import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { apiClient, apiUtils } from "./api.js";
import { API_BASE_URL } from "../config/apiConfig.js";

function makeAxiosError(status: number, config: InternalAxiosRequestConfig, message = "Unauthorized") {
  return new AxiosError(
    message,
    "ERR_BAD_REQUEST",
    config,
    undefined,
    {
      status,
      statusText: message,
      headers: {},
      config,
      data: { success: false, message, error: { code: "UNAUTHORIZED", message } },
    }
  );
}

describe("apiClient — automatic 401 access token refresh", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it("refreshes the access token on 401 and retries the original request once", async () => {
    localStorage.setItem("accessToken", "expired-token");

    let callCount = 0;
    const adapter: AxiosAdapter = async (config) => {
      callCount += 1;
      if (callCount === 1) {
        throw makeAxiosError(401, config);
      }
      expect(config.headers.Authorization).toBe("Bearer fresh-token");
      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { success: true, message: "OK", data: { id: "123" } },
      };
    };
    apiClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, "post").mockResolvedValueOnce({
      data: { success: true, message: "Token refreshed", data: { accessToken: "fresh-token" } },
    });

    const result = await apiUtils.get<{ id: string }>("/api/candidates/me");

    expect(result.data?.id).toBe("123");
    expect(callCount).toBe(2);
    expect(refreshSpy).toHaveBeenCalledOnce();
    expect(refreshSpy).toHaveBeenCalledWith(
      "/api/auth/refresh",
      undefined,
      expect.objectContaining({ baseURL: API_BASE_URL, withCredentials: true })
    );
    expect(localStorage.getItem("accessToken")).toBe("fresh-token");
  });

  it("deduplicates concurrent 401 refreshes into a single /api/auth/refresh call", async () => {
    localStorage.setItem("accessToken", "expired-token");

    const attemptsByUrl = new Map<string, number>();
    const adapter: AxiosAdapter = async (config) => {
      const url = config.url ?? "";
      const attempt = (attemptsByUrl.get(url) ?? 0) + 1;
      attemptsByUrl.set(url, attempt);

      if (attempt === 1) {
        throw makeAxiosError(401, config);
      }
      expect(config.headers.Authorization).toBe("Bearer shared-fresh-token");
      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { success: true, message: "OK", data: { url } },
      };
    };
    apiClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, "post").mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                data: {
                  success: true,
                  message: "Token refreshed",
                  data: { accessToken: "shared-fresh-token" },
                },
              }),
            15
          )
        )
    );

    const [r1, r2, r3] = await Promise.all([
      apiUtils.get<{ url: string }>("/api/a"),
      apiUtils.get<{ url: string }>("/api/b"),
      apiUtils.get<{ url: string }>("/api/c"),
    ]);

    expect(refreshSpy).toHaveBeenCalledOnce();
    expect(r1.data?.url).toBe("/api/a");
    expect(r2.data?.url).toBe("/api/b");
    expect(r3.data?.url).toBe("/api/c");
  });

  it("clears stored tokens and rejects without looping when refresh fails", async () => {
    localStorage.setItem("accessToken", "expired-token");
    localStorage.setItem("refreshToken", "stale");

    let callCount = 0;
    const adapter: AxiosAdapter = async (config) => {
      callCount += 1;
      throw makeAxiosError(401, config);
    };
    apiClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, "post").mockRejectedValueOnce(new Error("Refresh expired"));

    await expect(apiUtils.get("/api/candidates/me")).rejects.toThrow("Refresh expired");

    expect(callCount).toBe(1);
    expect(refreshSpy).toHaveBeenCalledOnce();
    expect(localStorage.getItem("accessToken")).toBeNull();
    expect(localStorage.getItem("refreshToken")).toBeNull();
  });

  it("does not attempt refresh or loop when /api/auth/login returns 401", async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw makeAxiosError(401, config, "Invalid email or password");
    };
    apiClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, "post");

    await expect(
      apiUtils.post("/api/auth/login", { email: "a@b.com", password: "wrong" })
    ).rejects.toMatchObject({ success: false, message: "Invalid email or password" });

    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it("uses the configured API base URL for regular API requests", async () => {
    const adapter: AxiosAdapter = async (config) => {
      expect(config.baseURL).toBe(API_BASE_URL);
      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { success: true, message: "OK", data: null },
      };
    };
    apiClient.defaults.adapter = adapter;

    await apiUtils.get("/api/auth/me");
  });
});

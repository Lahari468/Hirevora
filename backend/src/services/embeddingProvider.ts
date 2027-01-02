import { env } from "../config/env.js";
import { AppError } from "../types/index.js";

/** Matches PostgreSQL vector(768) columns and HNSW indexes across embedding and RAG tables. */
export const REQUIRED_VECTOR_DIMENSIONS = 768;

export interface EmbeddingResult {
  vector: number[];
  model: string;
  dimensions: number;
}

export interface EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  embedText(text: string): Promise<EmbeddingResult>;
}

const MAX_RETRY_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 4000;
const MAX_RETRY_AFTER_MS = 5000;
const MAX_TOTAL_RETRY_WAIT_MS = 6000;

let embeddingRetrySleep: (ms: number) => Promise<void> = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function setEmbeddingRetrySleepForTest(
  fn: ((ms: number) => Promise<void>) | null
): void {
  embeddingRetrySleep =
    fn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
}

function isRetryableStatus(status: number): boolean {
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function getSafeEndpoint(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return "unknown-endpoint";
  }
}

function sanitizeMessage(msg: string): string {
  return msg
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .slice(0, 300);
}

function extractProviderMessage(rawBody: string): string | undefined {
  if (!rawBody) return undefined;
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string };
      message?: string;
    };
    const msg = parsed.error?.message ?? parsed.message;
    return typeof msg === "string" && msg.trim()
      ? sanitizeMessage(msg.trim())
      : undefined;
  } catch {
    return undefined;
  }
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), MAX_RETRY_AFTER_MS);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? Math.min(delta, MAX_RETRY_AFTER_MS) : 0;
  }
  return null;
}

function computeDelayMs(attempt: number, retryAfterHeader: string | null): number {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) {
    return retryAfterMs;
  }
  const exponential = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(exponential + jitter, MAX_RETRY_DELAY_MS);
}

async function executeEmbeddingFetch(
  providerName: "openai" | "gemini",
  endpointUrl: string,
  model: string,
  buildInit: () => RequestInit
): Promise<Response> {
  let totalWaitMs = 0;

  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    let response: Response | null = null;
    let thrownError: unknown = null;

    try {
      response = await fetch(endpointUrl, buildInit());
    } catch (error) {
      thrownError = error;
    }

    if (response) {
      if (response.ok || !isRetryableStatus(response.status)) {
        return response;
      }

      if (attempt === MAX_RETRY_ATTEMPTS) {
        return response;
      }

      const rawDelay = computeDelayMs(attempt, response.headers.get("retry-after"));
      const remainingBudget = MAX_TOTAL_RETRY_WAIT_MS - totalWaitMs;
      if (remainingBudget <= 0) {
        return response;
      }
      const delayMs = Math.min(rawDelay, remainingBudget);
      totalWaitMs += delayMs;

      if (env.NODE_ENV === "development") {
        console.warn("[EmbeddingProvider] Retrying transient HTTP failure", {
          provider: providerName,
          status: response.status,
          attempt,
          maxAttempts: MAX_RETRY_ATTEMPTS,
          delayMs,
          endpoint: getSafeEndpoint(endpointUrl),
          model,
        });
      }

      await response.text().catch(() => "");
      await embeddingRetrySleep(delayMs);
      continue;
    }

    const isTimeout =
      thrownError instanceof Error &&
      (thrownError.name === "TimeoutError" || thrownError.name === "AbortError");

    if (isTimeout || attempt === MAX_RETRY_ATTEMPTS) {
      if (env.NODE_ENV === "development") {
        console.warn("[EmbeddingProvider] Network or timeout error", {
          provider: providerName,
          endpoint: getSafeEndpoint(endpointUrl),
          model,
          attempt,
          isTimeout,
          errorName: thrownError instanceof Error ? thrownError.name : "UnknownError",
        });
      }

      if (isTimeout) {
        throw new AppError(504, "AI_TIMEOUT", "Embedding provider request timed out");
      }

      throw new AppError(
        502,
        "AI_NETWORK_ERROR",
        "Failed to communicate with embedding provider"
      );
    }

    const rawDelay = computeDelayMs(attempt, null);
    const remainingBudget = MAX_TOTAL_RETRY_WAIT_MS - totalWaitMs;
    if (remainingBudget <= 0) {
      throw new AppError(
        502,
        "AI_NETWORK_ERROR",
        "Failed to communicate with embedding provider"
      );
    }
    const delayMs = Math.min(rawDelay, remainingBudget);
    totalWaitMs += delayMs;

    await embeddingRetrySleep(delayMs);
  }

  throw new AppError(
    502,
    "AI_NETWORK_ERROR",
    "Failed to communicate with embedding provider"
  );
}

async function buildHttpError(
  providerName: "openai" | "gemini",
  endpointUrl: string,
  model: string,
  response: Response
): Promise<AppError> {
  const rawBody = await response.text().catch(() => "");
  const providerMessage = extractProviderMessage(rawBody);

  if (env.NODE_ENV === "development") {
    console.warn("[EmbeddingProvider] Request failed", {
      provider: providerName,
      status: response.status,
      endpoint: getSafeEndpoint(endpointUrl),
      model,
      providerMessage: providerMessage ?? null,
    });
  }

  const devSuffix =
    env.NODE_ENV === "development" && providerMessage ? `: ${providerMessage}` : "";

  if (response.status === 401 || response.status === 403) {
    return new AppError(
      502,
      "AI_AUTH_ERROR",
      `Embedding provider authentication failed with status ${response.status}${devSuffix}`
    );
  }
  if (response.status === 404) {
    return new AppError(
      502,
      "AI_MODEL_NOT_FOUND",
      `Embedding model or endpoint not found (404)${devSuffix}`
    );
  }
  if (response.status === 429) {
    return new AppError(
      503,
      "AI_RATE_LIMITED",
      `Embedding provider rate limit exceeded (429)${devSuffix}`
    );
  }
  if (response.status >= 500) {
    return new AppError(
      502,
      "AI_PROVIDER_UNAVAILABLE",
      `Embedding provider returned server error (${response.status})${devSuffix}`
    );
  }

  return new AppError(
    502,
    "AI_PROVIDER_ERROR",
    `Embedding provider request failed with status ${response.status}${devSuffix}`
  );
}

function validateVector(values: unknown, expectedDimensions: number): number[] {
  if (!Array.isArray(values) || values.length !== expectedDimensions) {
    throw new AppError(
      502,
      "AI_INVALID_RESPONSE",
      `Embedding provider returned ${
        Array.isArray(values) ? values.length : 0
      } dimensions, expected ${expectedDimensions}`
    );
  }
  for (const v of values) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new AppError(
        502,
        "AI_INVALID_RESPONSE",
        "Embedding provider returned non-finite vector values"
      );
    }
  }
  return values;
}

class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;

  constructor(model: string, dimensions: number) {
    this.model = model;
    this.dimensions = dimensions;
  }

  async embedText(text: string): Promise<EmbeddingResult> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new AppError(400, "VALIDATION_ERROR", "Cannot embed empty text");
    }

    const baseUrl = (
      env.AI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/$/, "");
    const endpointUrl = `${baseUrl}/models/${encodeURIComponent(
      this.model
    )}:embedContent`;

    const response = await executeEmbeddingFetch(
      "gemini",
      endpointUrl,
      this.model,
      () => ({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.AI_API_KEY || "",
        },
        body: JSON.stringify({
          model: `models/${this.model}`,
          content: { parts: [{ text: trimmed }] },
          outputDimensionality: this.dimensions,
        }),
        signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
      })
    );

    if (!response.ok) {
      throw await buildHttpError("gemini", endpointUrl, this.model, response);
    }

    const body = (await response.json()) as {
      embedding?: { values?: unknown };
    };
    const vector = validateVector(body.embedding?.values, this.dimensions);
    return { vector, model: this.model, dimensions: this.dimensions };
  }
}

class OpenAiEmbeddingProvider implements EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;

  constructor(model: string, dimensions: number) {
    this.model = model;
    this.dimensions = dimensions;
  }

  async embedText(text: string): Promise<EmbeddingResult> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new AppError(400, "VALIDATION_ERROR", "Cannot embed empty text");
    }

    const baseUrl = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(
      /\/$/,
      ""
    );
    const endpointUrl = `${baseUrl}/embeddings`;

    const response = await executeEmbeddingFetch(
      "openai",
      endpointUrl,
      this.model,
      () => ({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.AI_API_KEY || ""}`,
        },
        body: JSON.stringify({
          model: this.model,
          input: trimmed,
          dimensions: this.dimensions,
        }),
        signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
      })
    );

    if (!response.ok) {
      throw await buildHttpError("openai", endpointUrl, this.model, response);
    }

    const body = (await response.json()) as {
      data?: Array<{ embedding?: unknown }>;
    };
    const vector = validateVector(body.data?.[0]?.embedding, this.dimensions);
    return { vector, model: this.model, dimensions: this.dimensions };
  }
}

let customEmbeddingProviderOverride: EmbeddingProvider | null = null;

export function setEmbeddingProviderForTest(
  provider: EmbeddingProvider | null
): void {
  customEmbeddingProviderOverride = provider;
}

export function getResolvedEmbeddingConfig(): {
  provider: "none" | "gemini" | "openai";
  model: string;
  dimensions: number;
} {
  const provider = env.AI_EMBEDDING_PROVIDER ?? env.AI_PROVIDER ?? "none";
  const defaultModel =
    provider === "openai" ? "text-embedding-3-small" : "gemini-embedding-001";
  const model = (env.AI_EMBEDDING_MODEL || defaultModel).trim();
  const dimensions = env.AI_EMBEDDING_DIMENSIONS || 768;
  return { provider, model, dimensions };
}

export function getEmbeddingProvider(): EmbeddingProvider {
  if (customEmbeddingProviderOverride) {
    return customEmbeddingProviderOverride;
  }

  const { provider, model, dimensions } = getResolvedEmbeddingConfig();
  if (provider === "none" || !env.AI_API_KEY) {
    throw new AppError(
      503,
      "AI_NOT_CONFIGURED",
      "AI embedding provider is not configured. Set AI_EMBEDDING_PROVIDER and AI_API_KEY in backend environment."
    );
  }

  if (provider === "gemini") {
    return new GeminiEmbeddingProvider(model, dimensions);
  }

  return new OpenAiEmbeddingProvider(model, dimensions);
}

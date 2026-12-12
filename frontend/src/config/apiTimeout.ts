export const PRODUCTION_API_TIMEOUT_FLOOR_MS = 70_000;

export function resolveApiTimeout(configuredTimeout?: string, mode = "development"): number {
  if (!configuredTimeout?.trim()) {
    return mode === "production" ? PRODUCTION_API_TIMEOUT_FLOOR_MS : 30000;
  }

  const timeout = Number(configuredTimeout);
  if (!Number.isSafeInteger(timeout) || timeout <= 0) {
    throw new Error("VITE_API_TIMEOUT must be a positive integer number of milliseconds.");
  }
  return mode === "production"
    ? Math.max(timeout, PRODUCTION_API_TIMEOUT_FLOOR_MS)
    : timeout;
}

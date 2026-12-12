import { resolveApiBaseUrl } from "./apiUrl.js";

export { resolveApiBaseUrl } from "./apiUrl.js";

export function resolveApiTimeout(configuredTimeout?: string): number {
  if (!configuredTimeout?.trim()) return 30000;

  const timeout = Number(configuredTimeout);
  if (!Number.isSafeInteger(timeout) || timeout <= 0) {
    throw new Error("VITE_API_TIMEOUT must be a positive integer number of milliseconds.");
  }
  return timeout;
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.MODE, import.meta.env.VITE_API_URL);
export const API_TIMEOUT = resolveApiTimeout(import.meta.env.VITE_API_TIMEOUT);

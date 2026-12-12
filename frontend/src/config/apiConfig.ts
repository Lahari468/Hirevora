import { resolveApiBaseUrl } from "./apiUrl.js";
import { resolveApiTimeout } from "./apiTimeout.js";

export { resolveApiBaseUrl } from "./apiUrl.js";
export { PRODUCTION_API_TIMEOUT_FLOOR_MS, resolveApiTimeout } from "./apiTimeout.js";

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.MODE, import.meta.env.VITE_API_URL);
export const API_TIMEOUT = resolveApiTimeout(import.meta.env.VITE_API_TIMEOUT, import.meta.env.MODE);

const LOCAL_API_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function resolveApiBaseUrl(mode: string, configuredUrl?: string): string {
  const value = configuredUrl?.trim();
  if (!value) {
    if (mode === "production") {
      throw new Error("VITE_API_URL must be set to the production API URL before building.");
    }
    return "";
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("VITE_API_URL must be a valid absolute HTTP(S) URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("VITE_API_URL must use HTTP or HTTPS.");
  }

  if (mode === "production") {
    if (LOCAL_API_HOSTS.has(parsed.hostname.toLowerCase())) {
      throw new Error("VITE_API_URL cannot point to localhost in production.");
    }
    if (parsed.protocol !== "https:") {
      throw new Error("VITE_API_URL must use HTTPS in production.");
    }
  }

  return value.replace(/\/+$/, "");
}

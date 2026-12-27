/**
 * Resolves the base URL for Synapse backend API calls.
 *
 * In production multi-service deployment on Vercel, requests to /api/* are
 * automatically routed directly to the Express backend service on the same domain.
 *
 * Therefore, when VITE_API_BASE_URL (or legacy VITE_API_URL) is undefined or empty,
 * this returns an empty string "", ensuring all frontend requests use relative
 * /api/* paths (e.g. /api/scores) without CORS issues.
 */
export function getApiBase(): string {
  const envUrl = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    ""
  ).trim();

  if (!envUrl) {
    return "";
  }

  // Normalize by removing any trailing slash or redundant /api suffix
  const trimmed = envUrl.replace(/\/$/, "");
  return trimmed.endsWith("/api") ? trimmed.slice(0, -4) : trimmed;
}

export const API_BASE = getApiBase();

/** Fired when the server says the session has ended. */
export const UNAUTHORIZED_EVENT = "synapse:unauthorized";

/**
 * fetch for the Synapse API: sends the session cookie and the header the server requires on writes,
 * gives up after 10 seconds, and reports an ended session.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-Synapse-CSRF", "1");
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
    signal: init.signal ?? AbortSignal.timeout(10_000),
  });
  // A wrong password on sign-in is also a 401, and is not an ended session
  if (res.status === 401 && !/\/auth\/(login|register|google|github|session)$/.test(path)) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  return res;
}

/** The server answered and said no. */
export class ScoreRejectedError extends Error {}

/** One id per finished match, so a resend is stored once. */
export const newSubmissionId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;

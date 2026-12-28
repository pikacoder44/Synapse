/** Unguessable, and compared with what the provider sends back. */
export function newOAuthState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The address GitHub sends the player back to: the app's origin, which the OAuth app must list as its callback. */
export function githubAuthorizeUrl(clientId: string, origin: string, state: string): string {
  const redirectUri = origin.replace(/\/$/, "");
  return `https://github.com/login/oauth/authorize?client_id=${clientId.trim()}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=read:user,user:email&state=${state}`;
}

/** Says "may": a refused window or script does not show who refused it. */
export const BLOCKED_SIGN_IN =
  "Having trouble signing in? Your ad blocker or browser extension may be blocking the login window. Please disable your ad blocker for this site and refresh the page once before trying again.";
export const BLOCKED_SIGN_IN_HELP =
  "Allowing Synapse on your blocker's site allowlist is enough; you can leave it on everywhere else. If your browser blocked the window itself, allow pop-ups for this site.";

export interface GoogleScript {
  loaded: boolean;
  failed: boolean;
  /** Blockers can swap the script for an empty stand-in that "loads" without this. */
  hasApi: boolean;
  online: boolean;
}

/** Opens Google's window, or reports why it cannot be opened. */
export function startGoogleSignIn(script: GoogleScript, open: () => void, onError: (message: string | null) => void): void {
  if (script.loaded && script.hasApi) {
    onError(null);
    open();
  } else if (!script.online) onError(googleSignInError("not_loaded"));
  // A script still on its way is never blamed on a blocker, however long it takes
  else if (script.loaded || script.failed) onError(BLOCKED_SIGN_IN);
  else onError(googleSignInError("still_loading"));
}

/** What to say when the Google window gives no token. `null`: the player closed it, so say nothing. */
export function googleSignInError(reason: string | undefined): string | null {
  if (reason === "popup_closed" || reason === "access_denied") return null;
  if (reason === "not_loaded") return "Google sign-in could not load. Check your connection, then reload.";
  if (reason === "still_loading") return "Google sign-in is still loading. Check your connection, or try again in a moment.";
  if (reason === "popup_failed_to_open") return BLOCKED_SIGN_IN;
  return "Google sign-in did not finish. Try again.";
}

/**
 * What GitHub sent the player back with. `null`: not a return from a sign-in this browser started
 * (a code or error from someone else's link is ignored). `message: null`: the player cancelled.
 */
export function readOAuthReturn(search: string, expectedState: string | null): { code: string } | { message: string | null } | null {
  const params = new URLSearchParams(search);
  if (!expectedState || params.get("state") !== expectedState) return null;
  const code = params.get("code");
  if (code) return { code };
  const error = params.get("error");
  if (!error) return null;
  return { message: error === "access_denied" ? null : "GitHub sign-in did not finish. Try again." };
}

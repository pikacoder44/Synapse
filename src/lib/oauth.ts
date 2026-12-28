/** Unguessable, and compared with what the provider sends back. */
export function newOAuthState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The address GitHub sends the player back to: the app's origin, which the OAuth app must list as its callback. */
export function githubAuthorizeUrl(clientId: string, origin: string, state: string): string {
  const redirectUri = origin.replace(/\/$/, "");
  return `https://github.com/login/oauth/authorize?client_id=${clientId.trim()}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=read:user,user:email&state=${state}`;
}

/** What to say when the Google window gives no token. `null`: the player closed it, so say nothing. */
export function googleSignInError(reason: string | undefined): string | null {
  if (reason === "popup_closed" || reason === "access_denied") return null;
  if (reason === "not_loaded") return "Google sign-in could not load. Check your connection or content blocker, then reload.";
  if (reason === "popup_failed_to_open") return "The Google window was blocked. Allow pop-ups and try again.";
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

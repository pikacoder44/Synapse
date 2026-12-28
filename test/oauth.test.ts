import assert from "node:assert/strict";
import test from "node:test";
import { BLOCKED_SIGN_IN, githubAuthorizeUrl, googleSignInError, newOAuthState, startGoogleSignIn, type GoogleScript } from "../src/lib/oauth.ts";

test("GitHub is told to come back to the app's origin, with the state", () => {
  const url = new URL(githubAuthorizeUrl(" client ", "https://app.example/", "st4te"));
  assert.equal(url.origin + url.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "client");
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.example");
  assert.equal(url.searchParams.get("state"), "st4te");
});

test("every Google failure but a closed window is told to the player", () => {
  assert.equal(googleSignInError("popup_closed"), null);
  assert.equal(googleSignInError("access_denied"), null);
  assert.match(googleSignInError("not_loaded") ?? "", /could not load/);
  assert.equal(googleSignInError("popup_failed_to_open"), BLOCKED_SIGN_IN);
  for (const reason of ["invalid_client", "unknown", undefined]) assert.match(googleSignInError(reason) ?? "", /did not finish/);
});

test("each OAuth state is 128 random bits, safe in a URL", () => {
  const states = new Set(Array.from({ length: 100 }, newOAuthState));
  assert.equal(states.size, 100);
  for (const state of states) assert.match(state, /^[0-9a-f]{32}$/);
});

const ready: GoogleScript = { loaded: true, failed: false, hasApi: true, online: true };
function click(change: Partial<GoogleScript>) {
  const said: (string | null)[] = [];
  let opened = 0;
  startGoogleSignIn({ ...ready, ...change }, () => opened++, (message) => said.push(message));
  return { opened, said };
}

test("a working Google sign-in opens the window and warns of nothing", () => {
  for (const change of [{}, { online: false }, { failed: true }]) {
    assert.deepEqual(click(change), { opened: 1, said: [null] }, JSON.stringify(change));
  }
});

test("a refused or stubbed Google script is explained once, and opens nothing", () => {
  for (const change of [{ loaded: false, failed: true }, { hasApi: false }]) {
    assert.deepEqual(click(change), { opened: 0, said: [BLOCKED_SIGN_IN] }, JSON.stringify(change));
  }
});

test("a slow script or no connection is not blamed on a blocker", () => {
  const slow = click({ loaded: false, hasApi: false });
  const offline = click({ loaded: false, hasApi: false, failed: true, online: false });
  for (const { opened, said } of [slow, offline]) {
    assert.equal(opened, 0);
    assert.equal(said.length, 1);
    assert.doesNotMatch(said[0] ?? "", /blocker|extension/);
  }
});

test("closing the window or refusing access says nothing", () => {
  for (const reason of ["popup_closed", "access_denied"]) assert.equal(googleSignInError(reason), null);
});

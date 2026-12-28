import assert from "node:assert/strict";
import test from "node:test";
import { githubAuthorizeUrl, googleSignInError, newOAuthState } from "../src/lib/oauth.ts";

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
  assert.match(googleSignInError("popup_failed_to_open") ?? "", /pop-ups/);
  for (const reason of ["invalid_client", "unknown", undefined]) assert.match(googleSignInError(reason) ?? "", /did not finish/);
});

test("each OAuth state is 128 random bits, safe in a URL", () => {
  const states = new Set(Array.from({ length: 100 }, newOAuthState));
  assert.equal(states.size, 100);
  for (const state of states) assert.match(state, /^[0-9a-f]{32}$/);
});

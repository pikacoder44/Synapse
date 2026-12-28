import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { newPasswordProblem } from "../src/lib/passwordRules.ts";
import { readOAuthReturn } from "../src/lib/oauth.ts";

test("new passwords: 12 characters to 72 bytes, not the username, not a common one", () => {
  assert.match(newPasswordProblem("elevenchars", "u") ?? "", /at least 12/);
  assert.equal(newPasswordProblem("twelve chars", "u"), null);
  assert.equal(newPasswordProblem("x".repeat(35) + "y".repeat(37), "u"), null);
  assert.match(newPasswordProblem("x".repeat(36) + "y".repeat(37), "u") ?? "", /too long/);
  assert.match(newPasswordProblem("é".repeat(36) + "e", "u") ?? "", /too long/);
  assert.match(newPasswordProblem("Some_Long_Name", "some_long_name") ?? "", /username/);
  assert.match(newPasswordProblem("PasswordPassword", "u") ?? "", /common/);
  assert.match(newPasswordProblem("aaaaaaaaaaaa", "u") ?? "", /common/);
});

// The server cannot be imported here (its own module system), so the two copies are compared as text
test("the client and server rules hold the same list, limits and messages", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const client = read("../src/lib/passwordRules.ts");
  const server = read("../server/src/validate.ts");
  const list = (source: string) =>
    [.../COMMON_PASSWORDS = new Set\(\[([\s\S]*?)\]\)/.exec(source)![1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(list(client), list(server));
  assert.ok(list(server).length > 20);
  for (const rule of ["MIN_PASSWORD_LENGTH = 12", "MAX_PASSWORD_BYTES = 72"]) {
    assert.ok(client.includes(rule) && server.includes(rule), rule);
  }
  for (const message of ["Password is too long. Use a shorter one.", "Password cannot be your username.", "This password is too common."]) {
    assert.ok(client.includes(message) && server.includes(message), message);
  }
});

test("a return from GitHub is read only for a sign-in this browser started", () => {
  assert.deepEqual(readOAuthReturn("?code=abc&state=s", "s"), { code: "abc" });
  assert.equal(readOAuthReturn("?code=abc&state=other", "s"), null);
  assert.equal(readOAuthReturn("?code=abc&state=s", null), null);
  assert.equal(readOAuthReturn("?code=abc", ""), null);
  assert.equal(readOAuthReturn("?error=access_denied", "s"), null);
  assert.deepEqual(readOAuthReturn("?error=access_denied&state=s", "s"), { message: null });
  assert.match((readOAuthReturn("?error=redirect_uri_mismatch&state=s", "s") as { message: string }).message, /did not finish/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { holdMatch, reloadKeepingMatch } from "../src/lib/matchAtRisk.ts";

function refresh(answer: boolean) {
  let asked = 0;
  let reloads = 0;
  reloadKeepingMatch(() => (asked++, answer), () => reloads++);
  return { asked, reloads };
}

test("with no match to lose, the page reloads without asking", () => {
  assert.deepEqual(refresh(false), { asked: 0, reloads: 1 });
});

test("a match at risk is reloaded only if the player agrees, and is forgotten once released", () => {
  const release = holdMatch();
  assert.deepEqual(refresh(false), { asked: 1, reloads: 0 });
  assert.deepEqual(refresh(true), { asked: 1, reloads: 1 });
  release();
  assert.deepEqual(refresh(false), { asked: 0, reloads: 1 });
});

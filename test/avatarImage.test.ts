import { test } from "node:test";
import assert from "node:assert/strict";
import { fitWithin, prepareAvatar } from "../src/lib/avatarImage.ts";

test("a picture is scaled down to 512px, never up", () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 512, height: 384 });
  assert.deepEqual(fitWithin(100, 2048), { width: 25, height: 512 });
  assert.deepEqual(fitWithin(64, 32), { width: 64, height: 32 });
  assert.deepEqual(fitWithin(9000, 1), { width: 512, height: 1 });
});

test("a file that cannot be decoded gives null", async () => {
  // Node has no createImageBitmap, which fails the same way as a corrupt file
  assert.equal(await prepareAvatar({ type: "image/png", size: 3 } as File), null);
});

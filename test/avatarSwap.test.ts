import { test } from "node:test";
import assert from "node:assert/strict";
import { swapAvatar } from "../src/lib/avatarSwap.ts";

const bucket = "https://x.supabase.co/storage/v1/object/public/avatars/";
const file = {} as File;

function run(over: Partial<Parameters<typeof swapAvatar>[0]> = {}) {
  const calls: string[] = [];
  const result = swapAvatar({
    file,
    url: `${bucket}1-old.png`,
    previous: `${bucket}1-old.png`,
    upload: async () => (calls.push("upload"), `${bucket}1-new.png`),
    save: async (url) => (calls.push(`save ${url}`), true),
    remove: async (url) => calls.push(`remove ${url}`),
    ...over,
  });
  return { calls, result };
}

test("replacing uploads, saves, then removes the old file", async () => {
  const { calls, result } = run();
  assert.equal((await result).status, "saved");
  assert.deepEqual(calls, ["upload", `save ${bucket}1-new.png`, `remove ${bucket}1-old.png`]);
});

test("a failed upload changes nothing", async () => {
  const { calls, result } = run({ upload: async () => null });
  assert.equal((await result).status, "upload-failed");
  assert.deepEqual(calls, []);
});

test("a failed save keeps both files, and the retry reuses the upload", async () => {
  const first = run({ save: async () => false });
  const { status, url } = await first.result;
  assert.equal(status, "save-failed");
  assert.deepEqual(first.calls, ["upload"]);
  const retry = run({ file: null, url });
  await retry.result;
  assert.deepEqual(retry.calls, [`save ${bucket}1-new.png`, `remove ${bucket}1-old.png`]);
});

test("clearing the picture removes the file", async () => {
  const { calls, result } = run({ file: null, url: null });
  await result;
  assert.deepEqual(calls, ["save null", `remove ${bucket}1-old.png`]);
});

test("an unchanged or outside picture is never removed", async () => {
  for (const over of [{ file: null }, { previous: "https://example.com/me.png" }, { previous: null }]) {
    const { calls, result } = run(over);
    await result;
    assert.ok(!calls.some((c) => c.startsWith("remove")));
  }
});

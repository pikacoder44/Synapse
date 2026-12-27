import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarFileName, saveFailureMessage, swapAvatar } from "../src/lib/avatarSwap.ts";

const bucket = "https://x.supabase.co/storage/v1/object/public/avatars/";
const file = {} as File;

function run(over: Partial<Parameters<typeof swapAvatar>[0]> = {}) {
  const calls: string[] = [];
  const result = swapAvatar({
    file,
    url: `${bucket}1-old.png`,
    previous: `${bucket}1-old.png`,
    upload: async () => (calls.push("upload"), `${bucket}1-new.png`),
    save: async (url) => (calls.push(`save ${url}`), { url: url ?? null, cleanupFailed: false }),
    ...over,
  });
  return { calls, result };
}

test("replacing uploads, then saves the new picture", async () => {
  const { calls, result } = run();
  assert.equal((await result).status, "saved");
  assert.deepEqual(calls, ["upload", `save ${bucket}1-new.png`]);
});

test("a failed upload changes nothing", async () => {
  const { calls, result } = run({ upload: async () => null });
  assert.equal((await result).status, "upload-failed");
  assert.deepEqual(calls, []);
});

test("a failed save keeps the upload, and the retry reuses it", async () => {
  const first = run({ save: async () => null });
  const { status, url } = await first.result;
  assert.equal(status, "save-failed");
  assert.deepEqual(first.calls, ["upload"]);
  const retry = run({ file: null, url });
  await retry.result;
  assert.deepEqual(retry.calls, [`save ${bucket}1-new.png`]);
});

test("clearing the picture saves an empty one", async () => {
  const { calls, result } = run({ file: null, url: null });
  await result;
  assert.deepEqual(calls, ["save null"]);
});

test("an unchanged picture is not sent", async () => {
  for (const over of [{ file: null }, { file: null, url: null, previous: undefined }]) {
    const { calls, result } = run(over);
    await result;
    assert.deepEqual(calls, ["save undefined"]);
  }
});

test("a failed cleanup is passed on", async () => {
  const { result } = run({ save: async (url) => ({ url: url ?? null, cleanupFailed: true }) });
  assert.equal((await result).cleanupFailed, true);
});

test("an upload is always named as the server requires", () => {
  const names = ["photo.PNG", "a.b.jpeg", "my photo", "x.p%2Dg", "x.../../etc", "x.", "x.ünï", "x.verylongextension"];
  for (const name of names) assert.match(avatarFileName(7, name, 123), /^7-123\.[A-Za-z0-9]{1,10}$/, name);
  assert.equal(avatarFileName(7, "photo.PNG", 123), "7-123.PNG");
  assert.equal(avatarFileName(7, "x.", 123), "7-123.img");
});

test("a failed save is explained by its status, without repeating the server", () => {
  assert.match(saveFailureMessage(409, true), /avatar changed or no longer exists.*Reload/);
  assert.match(saveFailureMessage(503, true), /temporarily unavailable.*later/);
  assert.match(saveFailureMessage(504, true), /timed out/);
  const generic = "Could not update your profile. Try again.";
  for (const status of [undefined, 400, 401, 429, 500, 502]) assert.equal(saveFailureMessage(status, true), generic);
  // A name-only save says nothing about pictures
  assert.doesNotMatch(saveFailureMessage(409, false), /avatar|picture/i);
  for (const status of [503, 504]) assert.equal(saveFailureMessage(status, false), generic);
});

/** Every icon, manifest and link-preview file that the page names exists, with the size it claims. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SITE_ORIGIN } from "../src/lib/routes.ts";

const pub = new URL("../public/", import.meta.url);
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const read = (path: string) => readFileSync(new URL(`.${path}`, pub));
const pngSize = (path: string) => {
  const file = read(path);
  assert.equal(file.toString("latin1", 1, 4), "PNG", path);
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
};

test("every file index.html names exists, and PNG icons have the size they claim", () => {
  const tags = [...html.matchAll(/<link [^>]*>/g)].map(([tag]) => tag);
  assert.ok(tags.length >= 9);
  for (const tag of tags) {
    const href = /href="([^"]+)"/.exec(tag)![1];
    assert.ok(read(href).length > 0, href);
    if (href.endsWith(".png")) assert.equal(pngSize(href), /sizes="([^"]+)"/.exec(tag)![1], href);
  }
  const ico = read("/favicon.ico");
  assert.deepEqual([0, 1, 2].map((i) => ico[6 + 16 * i]).sort((a, b) => a - b), [16, 32, 48]);
});

test("the manifest icons exist with the size they claim, and one is maskable", () => {
  const manifest = JSON.parse(read("/manifest.webmanifest").toString()) as { name: string; icons: { src: string; sizes: string; purpose?: string }[] };
  assert.equal(manifest.name, "Synapse");
  for (const icon of manifest.icons) assert.equal(pngSize(icon.src), icon.sizes, icon.src);
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
});

test("link previews use the production address and a file that exists", () => {
  const images = [...html.matchAll(/(?:og|twitter):image" content="([^"]+)"/g)].map((m) => new URL(m[1]));
  assert.equal(images.length, 2);
  for (const url of images) {
    assert.equal(url.origin, SITE_ORIGIN);
    assert.ok(read(url.pathname).length > 0);
  }
});

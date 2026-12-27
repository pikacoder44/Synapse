// Usage: node scripts/silhouettes/fetch.mjs <empty dir outside the repo>
// Downloads are untrusted data. build.mjs only rasterises them; nothing in them is executed or shipped.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const dir = process.argv[2];
if (!dir) throw new Error("usage: fetch.mjs <download dir>");
mkdirSync(dir, { recursive: true });
const sources = JSON.parse(readFileSync(new URL("sources.json", import.meta.url), "utf8"));
for (const [id, s] of Object.entries(sources)) {
  if (s.art || existsSync(`${dir}/${id}.svg`)) continue;
  const res = await fetch(s.url);
  const body = Buffer.from(await res.arrayBuffer());
  const text = body.toString();
  if (!res.ok || body.length > 300_000 || /<script|<image|<foreignObject|\son\w+=|href=["']http/i.test(text)) {
    console.error(`rejected ${id} (${res.status}, ${body.length} bytes)`);
    continue;
  }
  writeFileSync(`${dir}/${id}.svg`, body);
}

// Usage: node scripts/silhouettes/build.mjs <download dir>
// Rasterises each source (downloads and geometry.mjs), traces it into ONE evenodd path with
// zero padding, writes public/silhouettes/<id>.svg, catalog.json and ATTRIBUTION.md, then verifies.
// Needs rsvg-convert and ImageMagick.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { ART } from "./geometry.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const root = new URL("../../", import.meta.url).pathname;
const dl = process.argv[2];
if (!dl) throw new Error("usage: build.mjs <download dir>");
const sources = read("sources.json");
const items = read("items.json");
const tmp = mkdtempSync(`${tmpdir()}/sil-`);
const LIMIT = 12_000;

function raster(id, s) {
  let src = `${dl}/${id}.svg`;
  if (s.art) {
    src = `${tmp}/${id}.svg`;
    writeFileSync(src, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">${ART[id]}</svg>`);
  }
  execFileSync("rsvg-convert", ["-w", "1600", "-h", "1600", "-a", src, "-o", `${tmp}/a.png`], { timeout: 60_000 });
  const args = [`${tmp}/a.png`];
  if (s.alpha) args.push("-alpha", "extract", "-negate");
  else args.push("-background", "white", "-flatten", "-colorspace", "gray");
  if (s.crop) {
    const [w, h] = execFileSync("magick", ["identify", "-format", "%w %h", `${tmp}/a.png`]).toString().split(" ").map(Number);
    const [x, y, cw, ch] = s.crop;
    args.push("-crop", `${Math.round(cw * w)}x${Math.round(ch * h)}+${Math.round(x * w)}+${Math.round(y * h)}`, "+repage");
  }
  if (s.flip) args.push("-flop");
  if (s.rotate) args.push("-background", "white", "-rotate", String(s.rotate), "+repage");
  if (s.draw) {
    const [w] = execFileSync("magick", ["identify", "-format", "%w %h", `${tmp}/a.png`]).toString().split(" ").map(Number);
    const at = `scale ${w / s.draw.width},${w / s.draw.width} `;
    args.push("-stroke", "none", "-fill", "white", "-draw", at + s.draw.erase);
    args.push("-fill", "none", "-stroke", "black", "-strokewidth", String(s.draw.thickness), "-draw", `${at}stroke-linecap round ${s.draw.tail}`, "-stroke", "none");
  }
  args.push("-bordercolor", "white", "-border", "2", "-fuzz", "8%", "-trim", "+repage", "-resize", "1000x1000", "-bordercolor", "white", "-border", "2", "-depth", "8", "pgm:-");
  const buf = execFileSync("magick", args, { maxBuffer: 1 << 26 });
  const head = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(buf.subarray(0, 40).toString("latin1"));
  return { w: +head[1], h: +head[2], px: buf.subarray(head[0].length) };
}

/** Marching squares at `iso` (ink is darker), with linear interpolation. Returns closed loops. */
function contours({ w, h, px }, iso) {
  const v = (x, y) => px[y * w + x];
  const next = new Map();
  const key = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const lerp = (a, b) => (iso - a) / (b - a);
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
      const n = (a < iso) * 8 + (b < iso) * 4 + (c < iso) * 2 + (d < iso);
      if (n === 0 || n === 15) continue;
      const T = [x + lerp(a, b), y], R = [x + 1, y + lerp(b, c)], B = [x + lerp(d, c), y + 1], L = [x, y + lerp(a, d)];
      // segments are oriented with ink on the right, so loops chain end to start
      const segs = {
        1: [[B, L]], 2: [[R, B]], 3: [[R, L]], 4: [[T, R]], 5: [[T, L], [B, R]], 6: [[T, B]], 7: [[T, L]],
        8: [[L, T]], 9: [[B, T]], 10: [[L, B], [R, T]], 11: [[R, T]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]],
      }[n];
      for (const [p, q] of segs) next.set(key(p), { p, q: key(q) });
    }
  const loops = [];
  for (const start of next.keys()) {
    const loop = [];
    let k = start;
    while (next.has(k)) {
      const { p, q } = next.get(k);
      next.delete(k);
      loop.push(p);
      k = q;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  let max = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = len ? Math.abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > max) [max, at] = [d, i];
  }
  if (max <= eps) return [a, b];
  return [...rdp(pts.slice(0, at + 1), eps).slice(0, -1), ...rdp(pts.slice(at), eps)];
}

const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

function toPath(loops, eps) {
  const polys = loops
    .filter((l) => area(l) > Math.max(6, eps * eps * 6))
    .map((l) => {
      let far = 0;
      l.forEach((p, i) => { if (Math.hypot(p[0] - l[0][0], p[1] - l[0][1]) > Math.hypot(l[far][0] - l[0][0], l[far][1] - l[0][1])) far = i; });
      return [...rdp(l.slice(0, far + 1), eps).slice(0, -1), ...rdp([...l.slice(far), l[0]], eps).slice(0, -1)].map((p) => [Math.round(p[0]), Math.round(p[1])]);
    })
    .filter((p) => p.length > 2);
  const xs = polys.flat().map((p) => p[0]), ys = polys.flat().map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const join = (ns) => ns.map((n, i) => (i && n >= 0 ? " " : "") + n).join("");
  const d = polys
    .map((p) => {
      const rel = p.slice(1).flatMap((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]);
      return `M${join([p[0][0] - minX, p[0][1] - minY])}l${join(rel)}z`;
    })
    .join("");
  return { d, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

const catalog = [];
const failures = [];
for (const item of items) {
  const id = item.id.replace(/-/g, "_");
  const s = sources[id];
  try {
    if (!s) throw new Error("no source");
    const loops = contours(raster(id, s), 255 * (s.th ?? 0.55));
    let eps = 0.7, path, svg;
    do {
      path = toPath(loops, eps);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${path.w} ${path.h}"><path fill="#000" fill-rule="evenodd" d="${path.d}"/></svg>\n`;
      eps *= 1.25;
    } while (svg.length > LIMIT);
    writeFileSync(`${root}public/silhouettes/${id}.svg`, svg);
    catalog.push({ ...item, w: path.w, h: path.h });

    // verify: ink must reach all four edges
    writeFileSync(`${tmp}/v.svg`, svg);
    execFileSync("rsvg-convert", ["-w", "1000", "-h", "1000", "-a", "-b", "white", `${tmp}/v.svg`, "-o", `${tmp}/v.png`]);
    const [fw, fh, tw, th, tx, ty] = execFileSync("magick", [`${tmp}/v.png`, "-bordercolor", "white", "-border", "1", "-format", "%w %h ", "-write", "info:", "-fuzz", "40%", "-trim", "-format", "%w %h %X %Y", "info:"]).toString().split(/\s+/).map(Number);
    const pad = [tx - 1, ty - 1, fw - tw - tx - 1, fh - th - ty - 1];
    // 2 px: antialiasing eats that much off a pointed tip
    if (pad.some((n) => n > 2)) failures.push(`${id}: padding ${pad}`);
  } catch (e) {
    failures.push(`${id}: ${e.message.slice(0, 200)}`);
  }
}

writeFileSync(`${root}src/data/catalog.json`, JSON.stringify(catalog, null, 1) + "\n");
writeFileSync(
  `${root}public/silhouettes/ATTRIBUTION.md`,
  `# Silhouette credits\n\nAll files are traced to a single path by scripts/silhouettes/build.mjs (cropped, mirrored or rotated where needed).\n\n| File | Author | Licence | Source |\n|---|---|---|---|\n` +
    catalog.map((c) => { const s = sources[c.id.replace(/-/g, "_")]; return `| ${c.id.replace(/-/g, "_")}.svg | ${s.author.replace(/\|/g, "/")} | ${s.licence} | ${s.page || "drawn by this project"} |`; }).join("\n") + "\n",
);
// The footer links to a readable page; the .md stays for the repository
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const link = (u) => (/^https:\/\//.test(u ?? "") ? `<a href="${esc(u)}" rel="noreferrer">${esc(u)}</a>` : "drawn by this project");
writeFileSync(
  `${root}public/silhouettes/credits.html`,
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Silhouette credits · Synapse</title><meta name="theme-color" content="#101114"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png"><style>body{background:#101114;color:#f5f3ee;font:14px/1.5 system-ui,sans-serif;margin:0 auto;max-width:960px;padding:24px 16px}a{color:#7fd9e0}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px 8px 8px 0;border-bottom:1px solid #30343d;overflow-wrap:anywhere}</style><p><a href="/"><img src="/assets/brand/synapse-logo.svg" alt="Back to Synapse" width="163" height="24"></a></p><h1>Silhouette credits</h1><p>All files are traced to a single path (cropped, mirrored, rotated or retouched where needed).</p><table><tr><th>Object</th><th>Author</th><th>Licence</th><th>Source</th></tr>` +
    catalog.map((c) => { const s = sources[c.id.replace(/-/g, "_")]; return `<tr><td>${esc(c.name)}</td><td>${esc(s.author)}</td><td>${/^https:/.test(s.licence) ? link(s.licence) : esc(s.licence)}</td><td>${link(s.page)}</td></tr>`; }).join("") + "</table></html>\n",
);
const extra = readdirSync(`${root}public/silhouettes`).filter((f) => f.endsWith(".svg") && !catalog.some((c) => `${c.id.replace(/-/g, "_")}.svg` === f));
if (extra.length) failures.push(`files without a catalogue entry: ${extra.join(", ")}`);
rmSync(tmp, { recursive: true, force: true });
console.log(`${catalog.length}/${items.length} built`);
if (failures.length) { console.error(failures.join("\n")); process.exitCode = 1; }

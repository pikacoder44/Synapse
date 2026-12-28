/**
 * Writes the logo files from src/data/logo.json, the one place the geometry lives
 * (src/components/common/Logo.tsx reads the same file).
 *   node scripts/brand/build.mjs     needs rsvg-convert and ImageMagick
 *
 * The mark sits on a 24 unit grid: bowl 10, arm 4, gap 4. Use it at multiples of 12px for whole-pixel edges.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const root = new URL("../../", import.meta.url).pathname;
const { width, height, signal, receptor, word } = JSON.parse(readFileSync(`${root}src/data/logo.json`, "utf8"));
const out = `${root}public/assets/brand/`;
mkdirSync(out, { recursive: true });

const INK = "#101114";
const PAPER = "#f5f3ee";
const TANGERINE = "#ff9f43";
const TANGERINE_ON_LIGHT = "#d05a00"; // the bright one is only 1.8:1 on paper

const svg = (box, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-label="Synapse">${body}</svg>\n`;
const mark = (top, bottom) => `<path fill="${top}" d="${signal}"/><path fill="${bottom}" d="${receptor}"/>`;
const logo = (top, bottom) =>
  svg(`0 0 ${width} ${height}`, `${mark(top, bottom)}<path fill="${bottom}" fill-rule="evenodd" d="${word}"/>`);
const icon = (radius, inset) =>
  svg("0 0 32 32", `<rect width="32" height="32" rx="${radius}" fill="${INK}"/><g transform="translate(${inset} ${inset}) scale(${(32 - 2 * inset) / 24})">${mark(TANGERINE, PAPER)}</g>`);
const png = (source, size, file) =>
  execFileSync("rsvg-convert", ["-w", String(size), "-h", String(size), "-o", file], { input: source });

writeFileSync(`${out}synapse-mark.svg`, svg("0 0 24 24", mark(TANGERINE, PAPER)));
writeFileSync(`${out}synapse-mark-light.svg`, svg("0 0 24 24", mark(TANGERINE_ON_LIGHT, INK)));
writeFileSync(`${out}synapse-mark-mono.svg`, svg("0 0 24 24", mark("currentColor", "currentColor")));
writeFileSync(`${out}synapse-logo.svg`, logo(TANGERINE, PAPER));
writeFileSync(`${out}synapse-logo-light.svg`, logo(TANGERINE_ON_LIGHT, INK));
writeFileSync(`${out}synapse-logo-mono.svg`, logo("currentColor", "currentColor"));
writeFileSync(`${root}public/favicon.svg`, icon(6, 4));
for (const size of [16, 32, 192, 512]) png(icon(6, 4), size, `${out}icon-${size}.png`);
png(icon(0, 7), 512, `${out}icon-maskable-512.png`); // the mark stays inside the 80% circle Android may cut to
png(icon(0, 6), 180, `${out}apple-touch-icon.png`); // iOS rounds the corners itself

// Browsers and link previews ask for /favicon.ico by name; without it the app fallback answers with HTML
const ico = [16, 32, 48].map((size) => {
  const file = `${tmpdir()}/synapse-icon-${size}.png`;
  png(icon(6, 4), size, file);
  return file;
});
execFileSync("magick", [...ico, `${root}public/favicon.ico`]);
ico.forEach((file) => rmSync(file));

// Link preview, 1200x630: the logo beside the home page's key art
const card = execFileSync("rsvg-convert", ["-w", "500"], { input: logo(TANGERINE, PAPER) });
execFileSync("magick", [
  "-size", "1200x630", `xc:${INK}`,
  "(", `${root}public/assets/home/hero.webp`, "-crop", "1240x1260+330+130", "+repage", "-resize", "x630",
  "(", "+clone", "-alpha", "off", "-fill", "white", "-colorize", "100", "(", "-size", "630x90", "gradient:white-black", "-rotate", "90", ")", "-gravity", "west", "-composite", ")",
  "-alpha", "off", "-compose", "CopyOpacity", "-composite", ")",
  "-compose", "over", "-gravity", "east", "-composite",
  "png:-", "-gravity", "west", "-geometry", "+64+0", "-composite",
  "-strip", "-quality", "88", `${out}synapse-social.jpg`,
], { input: card });

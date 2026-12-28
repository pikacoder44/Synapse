/**
 * Writes the logo files from src/data/logo.json, the one place the geometry lives
 * (src/components/common/Logo.tsx reads the same file).
 *   node scripts/brand/build.mjs     needs rsvg-convert for the PNGs
 *
 * The mark sits on a 24 unit grid: bowl 10, arm 4, gap 4. Use it at multiples of 12px for whole-pixel edges.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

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
png(icon(6, 4), 32, `${out}favicon-32.png`);
png(icon(0, 6), 180, `${out}apple-touch-icon.png`); // iOS rounds the corners itself

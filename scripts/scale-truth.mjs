// Writes the server's table of true sizes. Run after adding or changing a ScaleGuess object.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('src/data/catalog.json', root), 'utf8'));
const pop = readFileSync(new URL('src/data/items/popCulture.ts', root), 'utf8');

export const truth = Object.fromEntries([
  ...catalog.map((c) => [c.id, c.metres]),
  ...[...pop.matchAll(/id: "([^"]+)"[\s\S]*?valueInMeters: ([\d.e+-]+),/g)].map((m) => [m[1], Number(m[2])]),
]);

if (process.argv[1] === new URL(import.meta.url).pathname) {
  writeFileSync(new URL('server/src/data/scaleTruth.json', root), JSON.stringify(truth, null, 1) + '\n');
  console.log(Object.keys(truth).length, 'objects');
}

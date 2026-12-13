// Bannerfall — entry program for the make.fun turn-based tactics bounty.
//
// The grader runs this file with Node. Its whole job is to hand the game
// in: copy game/ and screenshots/ from beside this file into the output
// directory (MAKEFUN_OUTPUT_DIR when set, /output otherwise), then write
// dossier.json there with the kit library's buildDossier so the judge
// can read the entry.
//
// If buildDossier refuses (a cap exceeded, a missing index.html, a
// screenshot too large), the refusal is printed and the process exits
// nonzero rather than handing in a partial entry.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the bounty gate scores with. Passing them here means a local
// run fails in exactly the places the gate would.
const GATE_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  cpSync(join(here, name), join(outDir, name), { recursive: true });
}

mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  const dossier = buildDossier(outDir, GATE_CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`Bannerfall: dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  console.error(`Bannerfall: buildDossier refused this entry: ${(err as Error).message}`);
  process.exitCode = 1;
}

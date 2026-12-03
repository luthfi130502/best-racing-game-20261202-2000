// Sunset Ridge Grand Prix — make.fun entrypoint (Node 22, stdlib only).
//
// What it does: copies this repo's game/ and screenshots/ into the output
// directory and writes /output/dossier.json, the summary the judge reads,
// using the vendored make.fun library (vendor/makefun-game.ts, unchanged).
//
// Local run (outside the grader's container, where /output is not writable):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: text_max_bytes shapes the dossier bytes; the rest refuse
// an entry the scorer would refuse (over 4 screenshots or one over 256 KiB;
// over 993 files in game/ or 48 MiB of game files in all).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

function treeBytes(dir: string): { files: number; bytes: number } {
  let files = 0, bytes = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const d = stack.pop()!;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) { files++; bytes += lstatSync(p).size; }
      else fail(`${p} is not a plain file or directory`);
    }
  }
  return { files, bytes };
}

function checkShots(dir: string): void {
  const names = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  if (names.length === 0) fail('screenshots/ holds no image (the first by name is the cover)');
  if (names.length > 4) fail(`screenshots/ has ${names.length} files (max 4)`);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    const buf = readFileSync(join(dir, name));
    if (buf.length > 262144) fail(`screenshots/${name} is ${buf.length} bytes (max 262144)`);
    const head = buf.subarray(0, 8);
    if (!head.equals(png) && !(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
      fail(`screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
}

// Pre-flight checks of our own, so a local run reports every problem at once
// instead of stopping at buildDossier's first refusal.
const gameDir = join(here, 'game');
if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html is missing');
const gameTree = treeBytes(gameDir);
if (gameTree.files > 993) fail(`game/ has ${gameTree.files} files (max 993)`);
if (gameTree.bytes > 50331648) fail(`game/ is ${gameTree.bytes} bytes (max 50331648)`);
if (!existsSync(join(here, 'screenshots'))) fail('screenshots/ is missing');
checkShots(join(here, 'screenshots'));

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) fail(`no dossier.json written: buildDossier refuses this entry: ${err.message}`);
  throw err;
}

console.log(`main.ts: wrote ${out}/dossier.json (game: ${gameTree.files} files, ${(gameTree.bytes / 1024).toFixed(1)} KiB)`);

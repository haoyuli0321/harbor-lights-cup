// Harbor Lights Cup — the hand-in program (Node 22, standard library only).
//
// It hands the game in: first it checks the entry against the gate's own caps
// (game/ file count and size, index.html size, screenshot count, size and
// format), then it copies game/ and screenshots/ beside this file to /output
// and writes /output/dossier.json with the vendored make.fun library, and
// finally it prints a short summary of what was handed in. Outside the
// grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program writes the same bytes on every run: it copies files as they are
// and the dossier is a pure function of them, so the grader's two runs agree.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// The gate's caps for a game entry, from the competition rules.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function isPngOrJpeg(path: string): 'png' | 'jpeg' | null {
  const head = new Uint8Array(8);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, head, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  if (Buffer.from(head).equals(PNG_MAGIC)) return 'png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  return null;
}

/**
 * Walk a directory tree the way the gate counts it: every file, directory and
 * link is an entry, file sizes are summed, and every path is measured in
 * UTF-8 bytes. Returns the problems found, if any.
 */
function checkGameTree(problems: string[]): { entries: number; bytes: number } {
  let entries = 0;
  let bytes = 0;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const dir = rel === '' ? gameDir : join(gameDir, rel);
    let listing;
    try {
      listing = readdirSync(dir, { withFileTypes: true });
    } catch {
      problems.push(`game/${rel === '' ? '' : `${rel}/`} cannot be read`);
      continue;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      entries += 1;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? 1000)) {
        problems.push(`game/${path} is over ${caps.game_path_max_bytes} bytes as a path`);
      }
      const full = join(gameDir, path);
      const st = lstatSync(full);
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) bytes += st.size;
      else problems.push(`game/${path} is a link or special file, not a plain file`);
    }
  }
  if (entries > (caps.game_max_files ?? 993)) {
    problems.push(`game/ holds ${entries} files and directories (max ${caps.game_max_files})`);
  }
  if (bytes > (caps.game_max_bytes ?? 50331648)) {
    problems.push(`game/ comes to ${bytes} bytes (max ${caps.game_max_bytes})`);
  }
  return { entries, bytes };
}

/** Check the entry before anything is copied: game/, index.html, screenshots/. */
function checkEntry(): { problems: string[]; shots: string[] } {
  const problems: string[] = [];
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    problems.push('game/ is missing or not a directory');
    return { problems, shots: [] };
  }
  checkGameTree(problems);
  const index = join(gameDir, 'index.html');
  if (!existsSync(index) || !statSync(index).isFile()) {
    problems.push('game/index.html is missing or not a regular file');
  } else if (statSync(index).size > 1048576) {
    problems.push(`game/index.html is ${statSync(index).size} bytes (max 1 MiB)`);
  }

  const shots: string[] = [];
  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    problems.push('screenshots/ is missing or not a directory');
    return { problems, shots };
  }
  for (const name of readdirSync(shotsDir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(shotsDir, name);
    if (!statSync(full).isFile()) continue;
    shots.push(name);
    if (!SHOT_NAME.test(name)) problems.push(`screenshots/${name}: a name is letters, digits and . _ -, not starting with . or -`);
    const size = statSync(full).size;
    if (size > (caps.screenshots?.max_bytes ?? 262144)) {
      problems.push(`screenshots/${name} is ${size} bytes (max ${caps.screenshots?.max_bytes})`);
    }
    if (isPngOrJpeg(full) === null) problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
  }
  if (shots.length < 3) problems.push(`screenshots/ holds ${shots.length} images (need 3 or 4)`);
  if (shots.length > (caps.screenshots?.max ?? 4)) {
    problems.push(`screenshots/ holds ${shots.length} images (max ${caps.screenshots?.max})`);
  }
  return { problems, shots };
}

function main(): void {
  const { problems, shots } = checkEntry();
  if (problems.length > 0) {
    console.error(`main.ts: entry refused before copying (${problems.length} ${problems.length === 1 ? 'reason' : 'reasons'}):`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
    return;
  }

  mkdirSync(out, { recursive: true });
  rmSync(join(out, 'game'), { recursive: true, force: true });
  rmSync(join(out, 'screenshots'), { recursive: true, force: true });
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

  let dossier: string;
  try {
    dossier = buildDossier(out, caps);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(join(out, 'dossier.json'), dossier);

  const gameStat = checkGameTree([]);
  console.log(
    `Harbor Lights Cup handed in: ${gameStat.entries} game entries (${gameStat.bytes} bytes), `
    + `${shots.length} screenshots (${shots.join(', ')}), dossier.json ${Buffer.byteLength(dossier)} bytes.`,
  );
}

main();

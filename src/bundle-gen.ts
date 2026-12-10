/* bundle-gen.ts - build the client bundle into public/bundle (Phase 3).
 *
 * The browser cannot run TypeScript, so this program transforms the
 * erasable-only engine sources to plain ES modules with the zero-
 * dependency stripper in src/strip-types.ts and publishes them as
 * static assets (unmetered, served by the Worker, same origin as the
 * API). The data ships as the same TSV the server seeds D1 from; the
 * client builds its in-memory index once on load (~75 ms), which is a
 * client-side operation and does not touch the 10 ms Worker CPU rule.
 *
 * The emitted files are committed (like public/openapi.json) and locked
 * by tests/bundle.test.ts, which regenerates them and requires the
 * full-dictionary parity between the bundle engine and the TS engine.
 * Deterministic: same sources in, same bytes out.
 *
 * Usage: node src/bundle-gen.ts
 * Code: MIT License. */

import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundleModule } from './strip-types.ts';
import { ENGINE_VERSION, DATA_VERSION } from './api.ts';

/* [repo source path, bundle output path]; tests/bundle.test.ts locks
 * every emitted file byte-for-byte against this list. */
export const MODULES: [string, string][] = [
  ['src/engine/fold.ts', 'public/bundle/engine/fold.js'],
  ['src/engine/data.ts', 'public/bundle/engine/data.js'],
  ['src/engine/morph-data.ts', 'public/bundle/engine/morph-data.js'],
  ['src/engine/ending.ts', 'public/bundle/engine/ending.js'],
  ['src/engine/morph.ts', 'public/bundle/engine/morph.js'],
  ['src/engine/engine.ts', 'public/bundle/engine/engine.js'],
  ['src/api.ts', 'public/bundle/api.js']
];

export function generateBundle(): void {
  for (const [srcPath, outPath] of MODULES) {
    const srcText = readFileSync(srcPath, 'utf8');
    const js = bundleModule(srcText, srcPath, ENGINE_VERSION, DATA_VERSION);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, js);
    console.log('bundle-gen: ' + srcPath + ' -> ' + outPath + ' (' + js.length + ' bytes)');
  }
  copyFileSync('data/greek_core_dict.tsv', 'public/bundle/greek-core-dict.tsv');
  console.log('bundle-gen: data/greek_core_dict.tsv -> public/bundle/greek-core-dict.tsv');
}

/* run as a CLI, not when imported by the tests */
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  generateBundle();
}

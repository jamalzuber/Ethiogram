#!/usr/bin/env node
// Builder runner v12 — TEST step. Runs in GitHub Actions (Node available).
// Reads: ID, BUILDER_WEBHOOK, BUILDER_SECRET.
// Checks (all must PASS or the workflow exits 1 and NOTHING deploys):
//  1. Every inline <script> in the site index.html parses (node --check).
//  2. builder-manifest/<id>.json exists, parses, and matches the request id/title.
//  3. If supabase/migrations/<id>* exists, it is non-empty (migration dry-run).
// Exits 0 = tests passed (deploy step runs), 1 = tests failed (workflow posts /fail).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ID = (process.env.ID || 'feature').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'feature';
const WEBHOOK = process.env.BUILDER_WEBHOOK || '';
const SECRET = process.env.BUILDER_SECRET || '';

const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
let failed = false;

async function progress(logText, phase = 'testing') {
  if (!WEBHOOK) return;
  try {
    await fetch(`${WEBHOOK}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(SECRET ? { 'x-builder-secret': SECRET } : {}) },
      body: JSON.stringify({ id: ID, phase, log: logText }),
    });
  } catch { /* best-effort */ }
}

function findIndexFile() {
  const cands = ['www/index.html', 'index.html', 'public/index.html'];
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

const idx = findIndexFile();
log(`Testing feature ${ID} (site index: ${idx || 'not found'})`);
await progress(`test started for ${ID}`);

// 1. JS parse check on every inline script.
if (idx) {
  const html = fs.readFileSync(idx, 'utf8');
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1]);
  log(`Inline script blocks: ${scripts.length}`);
  for (let i = 0; i < scripts.length; i++) {
    const tmp = `.builder-test-${i}.js`;
    fs.writeFileSync(tmp, scripts[i]);
    const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
    fs.rmSync(tmp, { force: true });
    if (r.status === 0) log(`PASS: script #${i} parses (node --check).`);
    else { log(`FAIL: script #${i} does not parse: ${(r.stderr || '').slice(0, 300)}`); failed = true; }
  }
} else {
  log('FAIL: site index.html missing — nothing to test.'); failed = true;
}


// 1b. External app scripts must parse too: a syntax error in app-v*.js is
// invisible to the inline check above and leaves every user on the loader.
const appCandidates = [];
for (const dir of ['.', 'www']) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* absent dir is fine */ }
  for (const n of names) if (/^app-v\d+\.js$/.test(n)) appCandidates.push(dir + '/' + n);
}
for (const [i, f] of appCandidates.entries()) {
  const tmp = '.builder-test-ext-' + i + '.mjs';
  try {
    fs.writeFileSync(tmp, fs.readFileSync(f));
    const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
    if (r.status === 0) log('PASS: ' + f + ' parses (node --check).');
    else { log('FAIL: ' + f + ' does not parse: ' + (r.stderr || '').slice(0, 300)); failed = true; }
  } finally { fs.rmSync(tmp, { force: true }); }
}

// 2. Manifest check.
const manPath = path.join('builder-manifest', `${ID}.json`);
if (fs.existsSync(manPath)) {
  try {
    const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    if (man.id === ID && typeof man.title === 'string' && man.title.length > 0) log(`PASS: manifest matches request (${man.title}).`);
    else { log('FAIL: manifest id/title mismatch.'); failed = true; }
  } catch (e) { log(`FAIL: manifest does not parse: ${e.message.slice(0, 200)}`); failed = true; }
} else {
  log(`FAIL: builder-manifest/${ID}.json missing (generate step did not run?).`); failed = true;
}

// 3. Supabase migration dry-run (if the repo ships migrations for this feature).
const migDir = 'supabase/migrations';
if (fs.existsSync(migDir)) {
  const files = fs.readdirSync(migDir).filter((f) => f.includes(ID) && f.endsWith('.sql'));
  for (const f of files) {
    const size = fs.statSync(path.join(migDir, f)).size;
    if (size > 0) log(`PASS: migration ${f} present (${size} bytes, non-empty).`);
    else { log(`FAIL: migration ${f} is empty.`); failed = true; }
  }
} else {
  log('SKIP: no supabase/migrations dir — no migration to dry-run.');
}

log(failed ? 'TESTS FAILED — deploy will be skipped and the request stays In progress.' : 'ALL TESTS PASSED.');
fs.writeFileSync('test.log', lines.join('\n') + '\n');
await progress(lines.join('\n'));
process.exit(failed ? 1 : 0);

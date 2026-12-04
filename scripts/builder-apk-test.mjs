#!/usr/bin/env node
// Test step for independent APK apps (TARGET=App). Mirrors builder-test.mjs checks for generated app.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const ID = (process.env.ID || 'app').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'app';
const WEBHOOK = process.env.BUILDER_WEBHOOK || '';
const SECRET = process.env.BUILDER_SECRET || '';
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
let failed = false;
async function progress(logText, phase = 'testing') {
  if (!WEBHOOK) return;
  try { await fetch(`${WEBHOOK}/progress`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(SECRET ? { 'x-builder-secret': SECRET } : {}) }, body: JSON.stringify({ id: ID, phase, log: logText }) }); } catch {}
}
log(`Testing independent app ${ID}`);
await progress(`test started for independent app ${ID}`);
const idx = path.join('generated-apps', ID, 'www', 'index.html');
if (!fs.existsSync(idx)) { log('FAIL: generated index.html missing'); failed = true; }
else {
  const html = fs.readFileSync(idx, 'utf8');
  if (/ethiogram/i.test(html)) { log('FAIL: generated app must not contain Ethiogram branding'); failed = true; } else log('PASS: no Ethiogram branding in generated app.');
  if (/TODO|placeholder|demo/i.test(html)) { log('WARN: TODO/placeholder text found (not failing, check manually)'); }
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
  log(`Inline script blocks: ${scripts.length}`);
  for (let i = 0; i < scripts.length; i++) {
    const tmp = `.builder-apk-test-${i}.js`;
    fs.writeFileSync(tmp, scripts[i]);
    const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
    fs.rmSync(tmp, { force: true });
    if (r.status === 0) log(`PASS: script #${i} parses`);
    else { log(`FAIL: script #${i} does not parse: ${(r.stderr || '').slice(0, 300)}`); failed = true; }
  }
}
const manPath = path.join('builder-manifest', `${ID}.json`);
if (fs.existsSync(manPath)) {
  try {
    const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    if (man.id === ID && man.packageName && man.packageName.startsWith('com.') && man.packageName !== 'com.ethiogram.aibuilder') log(`PASS: manifest package ${man.packageName}`);
    else { log('FAIL: manifest id/package mismatch'); failed = true; }
  } catch (e) { log(`FAIL: manifest does not parse: ${e.message}`); failed = true; }
} else { log('FAIL: builder-manifest missing'); failed = true; }
const capPath = path.join('generated-apps', ID, 'capacitor.config.json');
if (fs.existsSync(capPath)) {
  try { const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')); if (cap.appId) log(`PASS: capacitor appId ${cap.appId}`); else { log('FAIL: capacitor appId missing'); failed = true; } }
  catch (e) { log(`FAIL: capacitor config parse: ${e.message}`); failed = true; }
} else { log('FAIL: capacitor.config.json missing'); failed = true; }
log(failed ? 'TESTS FAILED — APK will not be built.' : 'ALL TESTS PASSED (independent app).');
fs.writeFileSync('test.log', lines.join('\n') + '\n');
await progress(lines.join('\n'));
process.exit(failed ? 1 : 0);

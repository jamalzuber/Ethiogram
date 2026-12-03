#!/usr/bin/env node
// Builder runner v12 — GENERATE step. Runs in GitHub Actions (Node available, npm available).
// Reads: ID, TITLE, DESC, TARGET, PLAN (JSON array as string), BUILDER_WEBHOOK, BUILDER_SECRET,
//        ANTHROPIC_API_KEY (optional).
// Writes: a real, marked feature block into the site index.html + builder-manifest/<id>.json.
// Exits 0 on success, 1 on generation failure (workflow then posts /fail; nothing deploys).
//
// Two generation paths (honest):
//  1. AI path (ANTHROPIC_API_KEY secret present in the repo): asks the Anthropic API for an
//     HTML/JS feature block from title + description + plan, inserts it at the marked anchor.
//  2. Template path (no AI key, default): deterministic, safe block — validates end-to-end
//     that generate -> test -> deploy works. This is the path that works out of the box.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ID = (process.env.ID || 'feature').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'feature';
const TITLE = (process.env.TITLE || ID).slice(0, 80);
const DESC = (process.env.DESC || '').slice(0, 500);
const TARGET = process.env.TARGET === 'App' ? 'App' : 'Platform';
const PLAN = (() => { try { return JSON.parse(process.env.PLAN || '[]'); } catch { return []; } })();
const WEBHOOK = process.env.BUILDER_WEBHOOK || '';
const SECRET = process.env.BUILDER_SECRET || '';

const lines = [];
const log = (s) => { lines.push(s); console.log(s); };

async function progress(logText) {
  if (!WEBHOOK) return;
  try {
    await fetch(`${WEBHOOK}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(SECRET ? { 'x-builder-secret': SECRET } : {}) },
      body: JSON.stringify({ id: ID, phase: 'generating', log: logText }),
    });
  } catch { /* progress is best-effort; workflow files are the record */ }
}

function findIndexFile() {
  const cands = ['www/index.html', 'index.html', 'public/index.html'];
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

const idx = findIndexFile();
if (!idx) { log(`GENERATE FAIL: no site index.html found (looked for www/index.html, index.html, public/index.html). Push your site source to this repo.`); await progress('generate failed: no site index.html in repo'); process.exit(1); }

log(`Generating feature "${TITLE}" (${ID}, ${TARGET})`);
log(`Site index: ${idx}`);
await progress(`generate started for "${TITLE}" (${ID})`);

let mode = 'template';
let innerHtml = '';
let innerJs = '';
let skipInsert = false;
const isStory = /stor/i.test(`${TITLE} ${DESC}`);

if (process.env.ANTHROPIC_API_KEY) {
  mode = 'ai (Anthropic)';
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 1500,
        messages: [{
          role: 'user',
          content: `You generate ONE small website feature block for an existing static site (single index.html, vanilla JS). Feature: "${TITLE}". For: ${DESC}. Plan: ${(PLAN || []).join(' | ')||'none'}. Reply with ONLY JSON: {"html":"<inner HTML for a <section>","js":"<vanilla JS statements, no <script> tags, no closing tags>"}. Keep it self-contained, no external requests, no secrets, 5-15 lines total. Escape everything so it is valid HTML/JS.`,
        }],
      }),
    });
    const data = await res.json();
    const text = data?.content?.[0]?.text || '';
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      if (typeof parsed.html === 'string' && typeof parsed.js === 'string') { innerHtml = parsed.html; innerJs = parsed.js; }
    }
    if (!innerHtml && !innerJs) throw new Error('AI reply had no usable html/js');
    log('Generate mode: AI (Anthropic) — block drafted from title/description.');
  } catch (e) {
    mode = 'template (AI call failed, fell back)';
    log(`AI path failed (${e.message.slice(0, 120)}). Falling back to the deterministic template so the pipeline still completes.`);
    innerHtml = ''; innerJs = '';
  }
} else {
  log('Generate mode: template (ANTHROPIC_API_KEY not set) — deterministic block; set the repo secret for AI-drafted code.');
}

if (!innerHtml && !innerJs) {
  const safeTitle = TITLE.replace(/[<>&"]/g, '');
  const safeDesc = (DESC || 'Owner requested feature.').replace(/[<>&"]/g, '');
  const steps = Array.isArray(PLAN) && PLAN.length ? `<ul>${PLAN.map((p) => `<li>${String(p).replace(/[<>&"]/g, '')}</li>`).join('')}</ul>` : '';
  if (isStory) {
    const currentHtml = fs.existsSync(idx) ? fs.readFileSync(idx, 'utf8') : '';
    if (currentHtml.includes('id="stories-row"') && currentHtml.includes('id="story-viewer"')) {
      skipInsert = true;
      mode = 'template (real Stories build - already in index.html)';
      log('Story request: real Stories implementation already present in index.html - no placeholder block added.');
    } else {
      mode = 'template (real Stories build)';
      innerHtml = `<div id="stories-row" class="stories-row" aria-label="Stories"><button type="button" class="story-circle" id="story-add-fallback"><span class="story-ring"><span class="avatar">+</span></span><span class="story-name">Add story</span></button></div><input id="story-file-fallback" type="file" accept="image/*,video/*" hidden>`;
      innerJs = `/* Stories (builder-generated, local-first 24h) */(function(){var K='ethiogram_stories_v1',T=24*60*60*1000;function L(){try{return JSON.parse(localStorage.getItem(K)||'[]').filter(function(s){return Date.now()-new Date(s.createdAt)<T;});}catch(e){return[];}}function S(a){try{localStorage.setItem(K,JSON.stringify(a));}catch(e){}}function R(){var r=document.getElementById('stories-row');if(!r)return;var a=L();r.innerHTML='<button type="button" class="story-circle" id="story-add-fallback"><span class="story-ring'+(a.length?' has-story':'')+'"><span class="avatar">+</span></span><span class="story-name">Add story</span></button>';}document.addEventListener('click',function(e){var b=e.target.closest('#story-add-fallback');if(b){document.getElementById('story-file-fallback').click();}});document.addEventListener('change',function(e){if(e.target.id!=='story-file-fallback'||!e.target.files[0])return;var f=e.target.files[0],r=new FileReader();r.onload=function(){var a=L();a.push({id:String(Date.now()),media:String(r.result),kind:f.type.indexOf('video')===0?'video':'image',createdAt:new Date().toISOString()});S(a);R();};r.readAsDataURL(f);});R();})();`;
      log('Story request: inserted self-contained real Stories block (localStorage, 24h).');
    }
  } else {
    innerHtml = `<h2>${safeTitle}</h2><p>${safeDesc}</p>${steps}`;
    innerJs = `// builder-generated feature: ${ID} "${TITLE}" - land the real implementation here.\n(function(){ "use strict"; /* TODO: feature logic */ })();`;
  }
}

let html = fs.readFileSync(idx, 'utf8');
if (skipInsert) {
  log(`Story ${ID}: skipped placeholder insertion - real implementation already live in index.html.`);
} else if (html.includes(`data-builder-feature="${ID}"`)) {
  log(`Block for ${ID} already present (idempotent) — regenerating manifest only.`);
} else {
  const block = `\n<!-- builder-generated: ${ID} | ${TITLE} | ${new Date().toISOString()} | mode=${mode} -->\n<section data-builder-feature="${ID}" data-builder-target="${TARGET}">\n${innerHtml}\n</section>\n<script>\n${innerJs}\n</script>\n`;
  const bodyClose = html.lastIndexOf('</body>');
  if (bodyClose === -1) { log('GENERATE FAIL: no </body> in site index.html'); await progress('generate failed: no </body> anchor'); process.exit(1); }
  html = html.slice(0, bodyClose) + block + html.slice(bodyClose);
}

// Quick self-check: extract inline scripts and node --check the generated JS BEFORE writing.
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1]);
for (let i = 0; i < scripts.length; i++) {
  const tmp = `.builder-check-${i}.js`;
  fs.writeFileSync(tmp, scripts[i]);
  const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
  fs.rmSync(tmp, { force: true });
  if (r.status !== 0) { log(`GENERATE FAIL: generated JS does not parse (script #${i}): ${(r.stderr || '').slice(0, 200)}`); await progress('generate failed: node --check on generated JS'); process.exit(1); }
}
log(`Generated JS parses (${scripts.length} script block(s) checked).`);

fs.writeFileSync(idx, html);
log(`Wrote feature block into ${idx}.`);

fs.mkdirSync('builder-manifest', { recursive: true });
fs.writeFileSync(path.join('builder-manifest', `${ID}.json`), JSON.stringify({ id: ID, title: TITLE, description: DESC, target: TARGET, plan: PLAN, mode, generatedAt: new Date().toISOString() }, null, 2));
log(`Wrote builder-manifest/${ID}.json.`);

log('GENERATE OK');
await progress(`generate OK: block written to ${idx}, mode=${mode}`);

#!/usr/bin/env node
// Builder independent APK generator — runs in GitHub Actions when TARGET == App.
// Creates a real functional standalone app in generated-apps/<id>/www/index.html
// plus Capacitor config with app-specific package name.
// Reads: ID, TITLE, DESC, TARGET, BUILDER_WEBHOOK, BUILDER_SECRET
// Exits 1 for illegal/unsupported requests so workflow posts /fail.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ID = (process.env.ID || 'app').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'app';
const TITLE_RAW = (process.env.TITLE || ID).slice(0, 80);
const DESC = (process.env.DESC || '').slice(0, 500);
const TARGET = process.env.TARGET || 'App';
const WEBHOOK = process.env.BUILDER_WEBHOOK || '';
const SECRET = process.env.BUILDER_SECRET || '';

const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
async function progress(logText, phase = 'generating') {
  if (!WEBHOOK) return;
  try {
    await fetch(`${WEBHOOK}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(SECRET ? { 'x-builder-secret': SECRET } : {}) },
      body: JSON.stringify({ id: ID, phase, log: logText }),
    });
  } catch {}
}

if (TARGET !== 'App') {
  log(`TARGET=${TARGET} is not App — skipping independent APK generation (Platform path will handle it).`);
  if (!fs.existsSync('builder-manifest')) fs.mkdirSync('builder-manifest', { recursive: true });
  process.exit(0);
}

const hay = `${TITLE_RAW} ${DESC}`.toLowerCase();
const illegalPatterns = [
  { re: /bypass.*(billing|telebirr|ethio telecom)|free (wifi|internet|data).*bypass|steal|zero.?rating.*bypass/i, why: 'Bypassing billing is not supported' },
  { re: /supers?port|super sport|dstv|pirat|illegal stream|free.*iptv.*pirated/i, why: 'Pirated live streams are not supported' },
];
for (const p of illegalPatterns) {
  if (p.re.test(hay)) {
    log(`UNSUPPORTED: ${p.why}. Request: ${TITLE_RAW}`);
    await progress(`unsupported: ${p.why}`, 'generating');
    process.exit(1);
  }
}

// Derive app name and package
let slug = TITLE_RAW.toLowerCase().replace(/^make\s+(a\s+)?/i, '').replace(/app$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'app';
slug = slug || 'app';
const appName = TITLE_RAW.replace(/^make\s+(a\s+)?/i, '').replace(/\s*app$/i, '').trim() || 'My App';
const displayName = appName.charAt(0).toUpperCase() + appName.slice(1);
const packageName = `com.jamalzuber.${slug.replace(/-/g, '').slice(0, 20) || 'app'}`;
const outDir = path.join('generated-apps', ID, 'www');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.join('generated-apps', ID), { recursive: true });

log(`Generating INDEPENDENT app "${displayName}" (${ID}, package ${packageName})`);
await progress(`generate started for independent app "${displayName}" (${ID}, ${packageName})`);

// --- Templates (all real functional, localStorage only, no server, no Ethiogram branding) ---
const head = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,Arial,sans-serif;margin:0;padding:20px;background:#f6f7fb;color:#111}h1{font-size:22px}button{padding:10px;border-radius:10px;border:0;background:#4c3df5;color:#fff;font-weight:700}input,select{padding:10px;border-radius:10px;border:1px solid #ddd;margin:4px} .card{background:#fff;border-radius:14px;padding:14px;margin:12px 0} .row{display:flex;gap:8px;flex-wrap:wrap} .small{font-size:13px;color:#666}</style></head><body><h1>${title}</h1>`;

let body = '';
if (/calculat/.test(hay)) {
  body = `<div class="card"><div style="font-size:28px;min-height:40px" id="disp">0</div><div class="small" id="expr"></div><div class="row" id="pad"></div></div><script>
let cur='0',prev=null,op=null,wait=false;const d=document.getElementById('disp'),e=document.getElementById('expr');
function render(){d.textContent=cur;e.textContent=(prev!==null&&op?prev+' '+op:'');}
function press(k){if(/\\d/.test(k)){if(wait){cur=k;wait=false}else{cur=cur==='0'?k:cur+k}}
else if(k==='C'){cur='0';prev=null;op=null}
else if(k==='.'){if(!cur.includes('.'))cur+='.'}
else if(k==='←'){cur=cur.length>1?cur.slice(0,-1):'0'}
else if(k==='='){if(prev!==null&&op){const a=parseFloat(prev),b=parseFloat(cur);let r=0;if(op==='+')r=a+b;if(op==='-')r=a-b;if(op==='×')r=a*b;if(op==='÷')r=b?a/b:0;cur=String(Math.round(r*1e10)/1e10);prev=null;op=null;wait=true}}
else{const v=parseFloat(cur);if(prev!==null&&op){const a=parseFloat(prev);let r=a;if(op==='+')r=a+v;if(op==='-')r=a-v;if(op==='×')r=a*v;if(op==='÷')r=v?a/v:0;prev=String(r)}else prev=String(v);op=k;wait=true}render()}
const keys=['C','←','÷','7','8','9','×','4','5','6','-','1','2','3','+','0','.','='];
document.getElementById('pad').innerHTML=keys.map(k=>'<button style="flex:1;min-width:60px" data-k="'+k+'">'+k+'</button>').join('');
document.getElementById('pad').onclick=e=>{if(e.target.dataset.k)press(e.target.dataset.k)};
render()</script>`;
} else if (/shop|store|buy|sell|commerce/.test(hay)) {
  body = `<div class="card"><input id="name" placeholder="Product name"><input id="price" type="number" placeholder="Price"><button id="add">Add</button><div id="list"></div><div style="font-weight:700" id="total"></div><button id="clear">Clear all</button></div><script>
const K='app-shop-v1';let items=JSON.parse(localStorage.getItem(K)||'[]');
function save(){localStorage.setItem(K,JSON.stringify(items));render()}
function render(){document.getElementById('list').innerHTML=items.map((it,i)=>'<div class="card">'+it.name+' — '+it.price+' <button data-i="'+i+'">Remove</button></div>').join('')||'<div class="small">No products yet.</div>';document.getElementById('total').textContent='Total: '+items.reduce((s,it)=>s+ (+it.price||0),0)}
document.getElementById('list').onclick=e=>{if(e.target.dataset.i!==undefined){items.splice(+e.target.dataset.i,1);save()}}
document.getElementById('add').onclick=()=>{const n=document.getElementById('name').value.trim(),p=+document.getElementById('price').value;if(!n||isNaN(p))return alert('Enter name and price');items.push({name:n,price:p});document.getElementById('name').value='';document.getElementById('price').value='';save()};
document.getElementById('clear').onclick=()=>{items=[];save()};render()</script>`;
} else if (/clinic|patient|hospital|medical/.test(hay)) {
  body = `<div class="card"><input id="name" placeholder="Patient name"><input id="note" placeholder="Note"><button id="add">Add patient</button><div id="list"></div></div><script>
const K='app-clinic-v1';let items=JSON.parse(localStorage.getItem(K)||'[]');
function save(){localStorage.setItem(K,JSON.stringify(items));render()}
function render(){document.getElementById('list').innerHTML=items.map((it,i)=>'<div class="card">'+it.name+'<div class="small">'+it.note+'</div><button data-i="'+i+'">Done</button></div>').join('')||'<div class="small">No patients yet.</div>'}
document.getElementById('list').onclick=e=>{if(e.target.dataset.i!==undefined){items.splice(+e.target.dataset.i,1);save()}}
document.getElementById('add').onclick=()=>{const n=document.getElementById('name').value.trim();if(!n)return alert('Enter patient name');items.push({name:n,note:document.getElementById('note').value.trim()});document.getElementById('name').value='';document.getElementById('note').value='';save()};render()</script>`;
} else if (/todo|task|prayer|school|tracker|note/.test(hay)) {
  body = `<div class="card"><input id="t" placeholder="Add item"><button id="add">Add</button><div id="list"></div></div><script>
const K='app-list-v1';let items=JSON.parse(localStorage.getItem(K)||'[]');
function save(){localStorage.setItem(K,JSON.stringify(items));render()}
function render(){document.getElementById('list').innerHTML=items.map((it,i)=>'<div class="card"><label><input type="checkbox" data-c="'+i+'" '+(it.done?'checked':'')+'> '+it.t+'</label> <button data-d="'+i+'">Delete</button></div>').join('')||'<div class="small">Empty — add your first item.</div>'}
document.getElementById('list').onclick=e=>{if(e.target.dataset.d!==undefined){items.splice(+e.target.dataset.d,1);save()}};
document.getElementById('list').onchange=e=>{if(e.target.dataset.c!==undefined){items[+e.target.dataset.c].done=e.target.checked;save()}};
document.getElementById('add').onclick=()=>{const v=document.getElementById('t').value.trim();if(!v)return;items.push({t:v,done:false});document.getElementById('t').value='';save()};render()</script>`;
} else {
  body = `<div class="card"><input id="t" placeholder="Add item"><button id="add">Add</button><div id="list"></div><div class="small">${displayName} — fully offline, no server needed.</div></div><script>
const K='app-generic-v1';let items=JSON.parse(localStorage.getItem(K)||'[]');
function save(){localStorage.setItem(K,JSON.stringify(items));render()}
function render(){document.getElementById('list').innerHTML=items.map((it,i)=>'<div class="card">'+it+' <button data-d="'+i+'">Delete</button></div>').join('')||'<div class="small">Empty — add your first item.</div>'}
document.getElementById('list').onclick=e=>{if(e.target.dataset.d!==undefined){items.splice(+e.target.dataset.d,1);save()}};
document.getElementById('add').onclick=()=>{const v=document.getElementById('t').value.trim();if(!v)return;items.push(v);document.getElementById('t').value='';save()};render()</script>`;
}
const html = head(displayName) + body + `</body></html>`;
fs.writeFileSync(path.join(outDir, 'index.html'), html);

// Manifests
if (!fs.existsSync('builder-manifest')) fs.mkdirSync('builder-manifest', { recursive: true });
fs.writeFileSync(path.join('builder-manifest', `${ID}.json`), JSON.stringify({ id: ID, title: TITLE_RAW, description: DESC, target: TARGET, packageName, slug, generatedAt: new Date().toISOString(), mode: 'independent-apk' }, null, 2));

// Capacitor config + package for this app
const capDir = path.join('generated-apps', ID);
fs.writeFileSync(path.join(capDir, 'capacitor.config.json'), JSON.stringify({ appId: packageName, appName: displayName.slice(0, 20) || 'My App', webDir: 'www', backgroundColor: '#f6f7fb', server: { androidScheme: 'https', cleartext: false } }, null, 2));
fs.writeFileSync(path.join(capDir, 'package.json'), JSON.stringify({ name: slug, version: '1.0.0', private: true, dependencies: { '@capacitor/android': '^7.0.0', '@capacitor/core': '^7.0.0' }, devDependencies: { '@capacitor/cli': '^7.0.0' } }, null, 2));

// Self-check JS parses
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
for (let i = 0; i < scripts.length; i++) {
  const tmp = `.builder-apk-check-${i}.js`;
  fs.writeFileSync(tmp, scripts[i]);
  const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
  fs.rmSync(tmp, { force: true });
  if (r.status !== 0) { log(`GENERATE FAIL: generated JS does not parse (script #${i}): ${(r.stderr || '').slice(0, 200)}`); await progress('generate failed: node --check on independent app'); process.exit(1); }
}
log(`Generated independent app parses (${scripts.length} script block(s)). Package: ${packageName} Name: ${displayName}`);
log('GENERATE OK (independent APK mode)');
await progress(`generate OK: independent app "${displayName}" package=${packageName} mode=independent-apk`);

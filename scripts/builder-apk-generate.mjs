#!/usr/bin/env node
// Builder independent APK generator — runs in GitHub Actions when TARGET == App.
// Creates a real functional standalone app in generated-apps/<id>/www/index.html
// plus Capacitor config with app-specific package name.
// Supports FIX MODE: "fix bugs in calculator", "fix crash when I press Save",
// "check for bugs and fix them" — reuses original package name, increments version.
// Reads: ID, TITLE, DESC, TARGET, BUILDER_WEBHOOK, BUILDER_SECRET, RUN_NUMBER (for versionCode)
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
const RUN_NUMBER = (process.env.RUN_NUMBER || '1').replace(/\D/g, '') || '1';
const VERSION_CODE = parseInt(RUN_NUMBER, 10) || 1;
// versionName: 1.0.<run_number> so fix builds visibly bump
const VERSION_NAME = `1.0.${RUN_NUMBER}`;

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

// FIX MODE detection — fixes reuse the original app's package name
const isFix = /\bfix\b|\bbugs?\b|\bcrash\b|check for bugs/i.test(hay);
let baseForSlug = TITLE_RAW;
if (isFix) {
  baseForSlug = TITLE_RAW
    .replace(/check for bugs and fix them( in)?( the)?/i, '')
    .replace(/fix (bugs?|crashes?)( in)?( the)?(app)?/i, '')
    .replace(/^fix\s+/i, '')
    .replace(/\s*app$/i, '')
    .trim();
  // "fix crash when I press Save in shop" -> try to find known app word
  const known = ['calculator','shop','clinic','school','prayer','todo','tracker','note'];
  const found = known.find(k => hay.includes(k));
  if (found && !/calculat|shop|clinic|school|prayer|todo|tracker/.test(baseForSlug.toLowerCase())) {
    baseForSlug = found;
  }
  log(`FIX MODE: detected fix command. Reusing original app "${baseForSlug}" (same package, version bump).`);
}
let slug = baseForSlug.toLowerCase().replace(/^make\s+(a\s+)?/i, '').replace(/\s*app$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'app';
slug = slug || 'app';
const appNameRaw = baseForSlug.replace(/^make\s+(a\s+)?/i, '').replace(/\s*app$/i, '').trim() || 'My App';
const displayName = appNameRaw.charAt(0).toUpperCase() + appNameRaw.slice(1);
const packageName = `com.jamalzuber.${slug.replace(/-/g, '').slice(0, 20) || 'app'}`;
const mode = isFix ? 'fix' : 'independent-apk';
const outDir = path.join('generated-apps', ID, 'www');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.join('generated-apps', ID), { recursive: true });

log(`Generating INDEPENDENT app "${displayName}" (${ID}, package ${packageName}, mode=${mode}, versionCode=${VERSION_CODE}, versionName=${VERSION_NAME})`);
await progress(`generate started for ${mode} app "${displayName}" (${ID}, ${packageName}, v${VERSION_CODE})`);

// --- Templates (all real functional, localStorage only, no server, no Ethiogram branding) ---
// Stability wrapper injected into EVERY generated app:
const stability = `<script>
/* Stability: never blank-crash — show safe error screen, keep last error for Report bug */
(function(){
  function showError(msg){
    try{localStorage.setItem('app_last_error', String(msg).slice(0,500)+' @ '+new Date().toISOString());}catch(e){}
    var d=document.createElement('div');
    d.style.cssText='position:fixed;inset:0;background:#fff;color:#111;padding:24px;z-index:9999;overflow:auto';
    d.innerHTML='<h2>Something went wrong</h2><p>The app hit an error — your saved data is still on this phone.</p><pre style="white-space:pre-wrap;background:#f6f7fb;padding:10px;border-radius:8px">'+String(msg).slice(0,500)+'</pre><button onclick="location.reload()" style="padding:12px;border-radius:10px;background:#4c3df5;color:#fff;font-weight:700">Reload app</button>';
    document.body.appendChild(d);
  }
  window.addEventListener('error', function(ev){ if(ev && ev.message) showError(ev.message); });
  window.addEventListener('unhandledrejection', function(ev){ if(ev && ev.reason) showError(ev.reason && ev.reason.message || ev.reason); });
})();
</script>`;

const head = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,Arial,sans-serif;margin:0;padding:20px;background:#f6f7fb;color:#111}h1{font-size:22px}button{padding:10px;border-radius:10px;border:0;background:#4c3df5;color:#fff;font-weight:700;cursor:pointer}input,select{padding:10px;border-radius:10px;border:1px solid #ddd;margin:4px} .card{background:#fff;border-radius:14px;padding:14px;margin:12px 0} .row{display:flex;gap:8px;flex-wrap:wrap} .small{font-size:13px;color:#666} .footer{margin-top:20px;padding:12px;background:#fff;border-radius:12px}</style></head><body><h1>${title}</h1>`;
const footer = (pkg, vc, vn) => `<div class="footer"><div class="small">${displayName} v${vn} (${pkg}) — fully offline, no server needed.</div><button id="reportBug" style="margin-top:8px;background:#fff;color:#111;border:1px solid #ddd">🐞 Report bug</button><div class="small" style="margin-top:6px">If something breaks, tap Report bug to copy details, then paste it in the Builder as a fix command.</div></div>
<script>
document.getElementById('reportBug').onclick=function(){
  var last='';try{last=localStorage.getItem('app_last_error')||'';}catch(e){}
  var txt='${displayName} bug report\\nChibi: '+new Date().toLocaleString()+'\\nVersion: ${vn} (${pkg})\\nLast error: '+(last||'none')+'\\nDevice: '+navigator.userAgent+'\\n\\nDescribe what happened: ';
  try{navigator.clipboard.writeText(txt);}catch(e){}
  alert('Bug details copied — paste them in the Builder as a fix command like \"fix bugs in ${displayName}: <describe>\".');
};
</script>`;

let body = '';
if (/calculat/.test(hay)) {
  body = `<div class="card"><div style="font-size:28px;min-height:40px" id="disp">0</div><div class="small" id="expr"></div><div class="row" id="pad"></div></div><script>
let cur='0',prev=null,op=null,wait=false;const d=document.getElementById('disp'),e=document.getElementById('expr');
function safe(v,fallback){const n=parseFloat(v);return isNaN(n)?fallback:n;}
function render(){try{d.textContent=cur||'0';e.textContent=(prev!==null&&op?prev+' '+op:'');}catch(err){}}
function press(k){try{
if(/\\d/.test(k)){if(wait){cur=k;wait=false}else{cur=cur==='0'?k:(cur+k)}}
else if(k==='C'){cur='0';prev=null;op=null}
else if(k==='.'){if(!cur.includes('.'))cur+='.'}
else if(k==='←'){cur=cur&&cur.length>1?cur.slice(0,-1):'0'}
else if(k==='='){if(prev!==null&&op){const a=safe(prev,0),b=safe(cur,0);let r=0;if(op==='+')r=a+b;if(op==='-')r=a-b;if(op==='×')r=a*b;if(op==='÷')r=b?a/b:0;if(!isFinite(r))r=0;cur=String(Math.round(r*1e10)/1e10);prev=null;op=null;wait=true}}
else{const v=safe(cur,0);if(prev!==null&&op){const a=safe(prev,0);let r=a;if(op==='+')r=a+v;if(op==='-')r=a-v;if(op==='×')r=a*v;if(op==='÷')r=v?a/v:0;if(!isFinite(r))r=0;prev=String(r)}else prev=String(v);op=k;wait=true}
render()}catch(err){}}
const keys=['C','←','÷','7','8','9','×','4','5','6','-','1','2','3','+','0','.','='];
const pad=document.getElementById('pad'); pad.innerHTML=''; keys.forEach(function(k){const b=document.createElement('button');b.style.flex='1';b.style.minWidth='60px';b.textContent=k;b.onclick=function(){press(k)};pad.appendChild(b);});
render()</script>`;
} else if (/shop|store|buy|sell|commerce/.test(hay)) {
  body = `<div class="card"><input id="name" placeholder="Product name"><input id="price" type="number" placeholder="Price"><button id="add">Add</button><div id="list"></div><div style="font-weight:700" id="total"></div><button id="clear">Clear all</button></div><script>
const K='app-shop-v1';let items=[];try{items=JSON.parse(localStorage.getItem(K)||'[]')||[];}catch(e){items=[]}
function save(){try{localStorage.setItem(K,JSON.stringify(items));}catch(e){} render()}
function render(){try{const list=document.getElementById('list'); list.innerHTML=''; if(!items.length){const d=document.createElement('div');d.className='small';d.textContent='No products yet.';list.appendChild(d);} items.forEach(function(it,i){const d=document.createElement('div');d.className='card';d.appendChild(document.createTextNode((it&&it.name||'Item')+' — '+(it&&it.price||0)+' '));const b=document.createElement('button');b.textContent='Remove';b.onclick=function(){items.splice(i,1);save()};d.appendChild(b);list.appendChild(d);}); document.getElementById('total').textContent='Total: '+items.reduce(function(s,it){return s+(+((it&&it.price)||0))},0);}catch(err){}}
document.getElementById('add').onclick=function(){const n=(document.getElementById('name').value||'').trim();const p=+document.getElementById('price').value;if(!n||isNaN(p)||p<0){alert('Enter a name and a valid price');return}items.push({name:n.slice(0,80),price:p});document.getElementById('name').value='';document.getElementById('price').value='';save()};
document.getElementById('clear').onclick=function(){items=[];save()};render()</script>`;
} else if (/clinic|patient|hospital|medical/.test(hay)) {
  body = `<div class="card"><input id="name" placeholder="Patient name"><input id="note" placeholder="Note"><button id="add">Add patient</button><div id="list"></div></div><script>
const K='app-clinic-v1';let items=[];try{items=JSON.parse(localStorage.getItem(K)||'[]')||[];}catch(e){items=[]}
function save(){try{localStorage.setItem(K,JSON.stringify(items));}catch(e){}render()}
function render(){try{const list=document.getElementById('list');list.innerHTML='';if(!items.length){const d=document.createElement('div');d.className='small';d.textContent='No patients yet.';list.appendChild(d)}items.forEach(function(it,i){const d=document.createElement('div');d.className='card';d.appendChild(document.createTextNode((it&&it.name)||'Patient'));const s=document.createElement('div');s.className='small';s.textContent=(it&&it.note)||'';d.appendChild(s);const b=document.createElement('button');b.textContent='Done';b.onclick=function(){items.splice(i,1);save()};d.appendChild(b);list.appendChild(d)});}catch(err){}}
document.getElementById('add').onclick=function(){const n=(document.getElementById('name').value||'').trim();if(!n){alert('Enter patient name');return}items.push({name:n.slice(0,80),note:(document.getElementById('note').value||'').trim().slice(0,200)});document.getElementById('name').value='';document.getElementById('note').value='';save()};render()</script>`;
} else if (/todo|task|prayer|school|tracker|note/.test(hay)) {
  body = `<div class="card"><input id="t" placeholder="Add item"><button id="add">Add</button><div id="list"></div></div><script>
const K='app-list-v1';let items=[];try{items=JSON.parse(localStorage.getItem(K)||'[]')||[];}catch(e){items=[]}
function save(){try{localStorage.setItem(K,JSON.stringify(items));}catch(e){}render()}
function render(){try{const list=document.getElementById('list');list.innerHTML='';if(!items.length){const d=document.createElement('div');d.className='small';d.textContent='Empty — add your first item.';list.appendChild(d)}items.forEach(function(it,i){const d=document.createElement('div');d.className='card';const lab=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.checked=!!(it&&it.done);cb.onchange=function(){it.done=cb.checked;save()};lab.appendChild(cb);lab.appendChild(document.createTextNode(' '+((it&&it.t)||'Item')));d.appendChild(lab);const b=document.createElement('button');b.textContent='Delete';b.onclick=function(){items.splice(i,1);save()};d.appendChild(b);list.appendChild(d)});}catch(err){}}
document.getElementById('add').onclick=function(){const v=(document.getElementById('t').value||'').trim();if(!v){alert('Type something first');return}items.push({t:v.slice(0,200),done:false});document.getElementById('t').value='';save()};render()</script>`;
} else {
  body = `<div class="card"><input id="t" placeholder="Add item"><button id="add">Add</button><div id="list"></div><div class="small">${displayName} — fully offline, no server needed.</div></div><script>
const K='app-generic-v1';let items=[];try{items=JSON.parse(localStorage.getItem(K)||'[]')||[];}catch(e){items=[]}
function save(){try{localStorage.setItem(K,JSON.stringify(items));}catch(e){}render()}
function render(){try{const list=document.getElementById('list');list.innerHTML='';if(!items.length){const d=document.createElement('div');d.className='small';d.textContent='Empty — add your first item.';list.appendChild(d)}items.forEach(function(it,i){const d=document.createElement('div');d.className='card';d.appendChild(document.createTextNode(String(it||'Item')+' '));const b=document.createElement('button');b.textContent='Delete';b.onclick=function(){items.splice(i,1);save()};d.appendChild(b);list.appendChild(d)});}catch(err){}}
document.getElementById('add').onclick=function(){const v=(document.getElementById('t').value||'').trim();if(!v){alert('Type something first');return}items.push(v.slice(0,200));document.getElementById('t').value='';save()};render()</script>`;
}
const html = head(displayName) + stability + body + footer(packageName, VERSION_CODE, VERSION_NAME) + `</body></html>`;
fs.writeFileSync(path.join(outDir, 'index.html'), html);

// Manifests
if (!fs.existsSync('builder-manifest')) fs.mkdirSync('builder-manifest', { recursive: true });
fs.writeFileSync(path.join('builder-manifest', `${ID}.json`), JSON.stringify({ id: ID, title: TITLE_RAW, description: DESC, target: TARGET, packageName, slug, versionCode: VERSION_CODE, versionName: VERSION_NAME, isFix, generatedAt: new Date().toISOString(), mode }, null, 2));

// Capacitor config + package for this app (version stamped here, applied to Android build.gradle in workflow)
const capDir = path.join('generated-apps', ID);
fs.writeFileSync(path.join(capDir, 'capacitor.config.json'), JSON.stringify({ appId: packageName, appName: displayName.slice(0, 20) || 'My App', webDir: 'www', backgroundColor: '#f6f7fb', server: { androidScheme: 'https', cleartext: false } }, null, 2));
fs.writeFileSync(path.join(capDir, 'package.json'), JSON.stringify({ name: slug, version: VERSION_NAME, versionCode: VERSION_CODE, private: true, dependencies: { '@capacitor/android': '^7.0.0', '@capacitor/core': '^7.0.0' }, devDependencies: { '@capacitor/cli': '^7.0.0' } }, null, 2));

// Self-check JS parses (all script blocks incl. stability + footer)
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
for (let i = 0; i < scripts.length; i++) {
  const tmp = `.builder-apk-check-${i}.js`;
  fs.writeFileSync(tmp, scripts[i]);
  const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
  fs.rmSync(tmp, { force: true });
  if (r.status !== 0) { log(`GENERATE FAIL: generated JS does not parse (script #${i}): ${(r.stderr || '').slice(0, 200)}`); await progress('generate failed: node --check on independent app'); process.exit(1); }
}
// Stability checks
if (!html.includes('app_last_error')) { log('GENERATE FAIL: stability handler missing'); process.exit(1); }
if (!html.includes('reportBug')) { log('GENERATE FAIL: Report bug button missing'); process.exit(1); }
if (/ethiogram/i.test(html)) { log('GENERATE FAIL: ethiogram branding leaked into independent app'); process.exit(1); }
log(`Generated independent app parses (${scripts.length} script block(s)). Package: ${packageName} Name: ${displayName} Version: ${VERSION_CODE}/${VERSION_NAME} Mode: ${mode}`);
log(`GENERATE OK (${mode} mode)`);
await progress(`generate OK: ${mode} app "${displayName}" package=${packageName} version=${VERSION_CODE}/${VERSION_NAME} mode=${mode}`);

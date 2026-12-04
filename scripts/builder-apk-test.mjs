#!/usr/bin/env node
// QUALITY test gate: static checks + REAL DOM functional tests via jsdom.
// Exercises buttons (add/edit/delete/search/cart/history etc.) and asserts persistence.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const ID = (process.env.ID || 'app').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'app';
const WEBHOOK = process.env.BUILDER_WEBHOOK || '';
const SECRET = process.env.BUILDER_SECRET || '';
const lines = [];
const log = (s) => { lines.push(s); console.log(s); };
let failed = false;
function fail(msg) { log('FAIL: ' + msg); failed = true; }
function pass(msg) { log('PASS: ' + msg); }
async function progress(t, phase = 'testing') { if (!WEBHOOK) return; try { await fetch(WEBHOOK + '/progress', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(SECRET ? { 'x-builder-secret': SECRET } : {}) }, body: JSON.stringify({ id: ID, phase, log: t }) }); } catch {} }
log('Testing QUALITY app ' + ID);
const idx = path.join('generated-apps', ID, 'www', 'index.html');
if (!fs.existsSync(idx)) { fail('generated index.html missing'); var manPath0 = path.join('builder-manifest', ID + '.json'); log('TESTS FAILED'); process.exit(1); }
const html = fs.readFileSync(idx, 'utf8');
if (/ethiogram/i.test(html)) fail('Ethiogram branding leaked'); else pass('no Ethiogram branding');
if (!html.includes('app_last_error')) fail('stability handler missing'); else pass('stability handler present');
if (!html.includes('reportBug')) fail('Report bug missing'); else pass('Report bug present');
if (!html.includes('Something went wrong')) fail('safe screen missing'); else pass('safe screen present');
if (!html.includes('bottom-nav')) fail('bottom navigation missing'); else pass('bottom navigation present');
if ((html.match(/data-screen=/g) || []).length < 2) fail('multi-screen missing (<2 screens)'); else pass('multi-screen present (' + (html.match(/data-screen=/g) || []).length + ')');
if (/lorem|TODO.*feature logic|land the real implementation/i.test(html)) fail('placeholder text present'); else pass('no placeholder text');
// JS parse
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
for (let i = 0; i < scripts.length; i++) { const tmp = '.builder-apk-test-' + i + '.js'; fs.writeFileSync(tmp, scripts[i]); const r = spawnSync('node', ['--check', tmp], { encoding: 'utf8' }); fs.rmSync(tmp, { force: true }); if (r.status === 0) pass('script #' + i + ' parses'); else { fail('script #' + i + ' parse: ' + (r.stderr || '').slice(0, 300)); } }
const manPath = path.join('builder-manifest', ID + '.json');
let man = null;
if (fs.existsSync(manPath)) { try { man = JSON.parse(fs.readFileSync(manPath, 'utf8')); if (man.packageName && man.packageName.startsWith('com.') && man.packageName !== 'com.ethiogram.aibuilder' && man.appType && Array.isArray(man.features) && man.features.length >= 4 && Array.isArray(man.screens) && man.screens.length >= 2) pass('manifest ' + man.packageName + ' type=' + man.appType + ' v' + man.versionCode + ' features=' + man.features.length); else fail('manifest incomplete: ' + JSON.stringify(man).slice(0, 300)); } catch (e) { fail('manifest parse ' + e.message); } } else fail('manifest missing');
const capPath = path.join('generated-apps', ID, 'capacitor.config.json');
if (!fs.existsSync(capPath)) fail('capacitor config missing'); else pass('capacitor config present');

// ---- jsdom functional tests ----
let JSDOM;
try { const m = await import('jsdom'); JSDOM = m.JSDOM; } catch (e) { fail('jsdom not available (install jsdom in workflow test step): ' + e.message); }
if (JSDOM && man && !failed) {
  try {
    const dom = new JSDOM(html, { url: 'http://localhost', runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable' });
    const { window } = dom; const doc = window.document;
    window.alert = () => {};
    await new Promise(r => setTimeout(r, 300));
    function setVal(id, v) { const el = doc.getElementById(id); if (!el) throw new Error('missing #' + id); el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); }
    function clickBtnText(container, text) { const btns = [...(container || doc).querySelectorAll('button')]; const b = btns.find(x => (x.textContent || '').trim() === text || (x.textContent || '').trim().startsWith(text)); if (!b) throw new Error('button not found: ' + text); b.dispatchEvent(new window.Event('click', { bubbles: true })); return b; }
    function clickById(id) { const el = doc.getElementById(id); if (!el) throw new Error('missing #' + id); el.dispatchEvent(new window.Event('click', { bubbles: true })); }
    async function tick() { await new Promise(r => setTimeout(r, 120)); }
    const type = man.appType;
    if (type === 'calculator') {
      clickBtnText(doc.getElementById('pad'), '7'); clickBtnText(doc.getElementById('pad'), '+'); clickBtnText(doc.getElementById('pad'), '8'); clickBtnText(doc.getElementById('pad'), '='); await tick();
      if (doc.getElementById('disp').textContent.trim() === '15') pass('calculator 7+8=15'); else fail('calculator 7+8 expected 15 got ' + doc.getElementById('disp').textContent);
      clickById('memMPlus'); await tick();
      clickBtnText(doc.getElementById('pad'), 'C'); clickBtnText(doc.getElementById('pad'), '9'); clickBtnText(doc.getElementById('pad'), '÷'); clickBtnText(doc.getElementById('pad'), '0'); clickBtnText(doc.getElementById('pad'), '='); await tick();
      const dz = doc.getElementById('disp').textContent.trim();
      if (dz === '0' || dz === 'Error' || !isNaN(parseFloat(dz))) pass('calculator division-by-zero safe (' + dz + ')'); else fail('division by zero unsafe: ' + dz);
      const hist = window.localStorage.getItem('app-calc-history') || '[]';
      if (hist.includes('7 + 8 = 15')) pass('calculator history persisted'); else fail('calculator history missing: ' + hist.slice(0, 200));
      clickById('clearHistory'); await tick();
      if ((window.localStorage.getItem('app-calc-history') || '[]') === '[]') pass('calculator clear history works'); else fail('clear history failed');
    } else if (type === 'livestream') {
      for (let w = 0; w < 50 && !window.localStorage.getItem('app-livetv-channels'); w++) await tick();
      let seed = JSON.parse(window.localStorage.getItem('app-livetv-channels') || '[]');
      if (seed.length === 1 && seed[0].name === 'Test Stream') pass('livestream preloads only public Test Stream'); else fail('livestream preload wrong: ' + JSON.stringify(seed).slice(0, 200));
      doc.querySelector('[data-nav="add"]').dispatchEvent(new window.Event('click', { bubbles: true })); await tick();
      setVal('stName', 'My Channel'); setVal('stUrl', 'https://example.com/stream.m3u8'); setVal('stCat', 'News'); setVal('stEpg', 'Morning Show'); clickById('addStreamBtn'); await tick();
      let chans = JSON.parse(window.localStorage.getItem('app-livetv-channels') || '[]');
      if (chans.length === 2 && chans[1].name === 'My Channel') pass('livestream add channel persisted'); else fail('add channel failed: ' + JSON.stringify(chans).slice(0, 300));
      setVal('search', 'My Chan'); await tick();
      if (doc.getElementById('chanGrid').textContent.includes('My Channel')) pass('livestream search works'); else fail('livestream search failed');
      setVal('catFilter', 'News'); await tick();
      if (doc.getElementById('chanGrid').textContent.includes('My Channel') && !doc.getElementById('chanGrid').textContent.includes('Test Stream')) pass('livestream category filter works'); else fail('category filter failed');
      setVal('catFilter', ''); setVal('search', 'My Chan'); await tick();
      clickBtnText(doc.getElementById('chanGrid'), '☆ Favorite'); await tick();
      chans = JSON.parse(window.localStorage.getItem('app-livetv-channels') || '[]');
      if (chans.find(c => c.name === 'My Channel').fav) pass('livestream favorite works'); else fail('favorite failed');
      const firstCard = doc.querySelector('#chanGrid .chan-card'); if (firstCard) firstCard.dispatchEvent(new window.Event('click', { bubbles: true })); await tick();
      clickById('playBtn'); await tick();
      if (doc.getElementById('playerStatus').textContent) pass('livestream play toggle sets status: ' + doc.getElementById('playerStatus').textContent); else fail('play toggle no status');
      doc.querySelector('[data-nav="add"]').dispatchEvent(new window.Event('click', { bubbles: true })); await tick();
      clickBtnText(doc.getElementById('myList'), 'Delete'); await tick();
      chans = JSON.parse(window.localStorage.getItem('app-livetv-channels') || '[]');
      // Delete in myList deletes first item (Test seeded first) - acceptable: assert count dropped by 1 from 2 to 1
      if (chans.length === 1) pass('livestream delete channel works'); else fail('delete failed count=' + chans.length);
    } else if (type === 'shop') {
      setVal('pName', 'Test Bread'); setVal('pPrice', '25'); setVal('pStock', '10'); clickById('addProduct'); await tick();
      let prods = JSON.parse(window.localStorage.getItem('app-shop-products') || '[]');
      if (prods.length === 1 && prods[0].name === 'Test Bread') pass('shop add product persisted'); else fail('shop add failed: ' + JSON.stringify(prods).slice(0, 200));
      setVal('search', 'Bread'); await tick();
      if (doc.getElementById('productList').textContent.includes('Test Bread')) pass('shop search finds product'); else fail('shop search failed');
      setVal('search', 'zzzznomatch'); await tick();
      if (doc.getElementById('productList').textContent.includes('No products found')) pass('shop search empty state'); else fail('shop search empty state missing');
      setVal('search', 'Bread'); await tick();
      clickBtnText(doc.getElementById('productList'), 'Add to cart'); await tick();
      const cart = JSON.parse(window.localStorage.getItem('app-shop-cart') || '[]');
      if (cart.length === 1 && cart[0].qty === 1) pass('shop add to cart works'); else fail('shop cart failed: ' + JSON.stringify(cart));
      if (doc.getElementById('cartTotal').textContent.includes('25')) pass('shop cart total 25'); else fail('shop cart total wrong: ' + doc.getElementById('cartTotal').textContent);
      clickById('checkout'); await tick();
      prods = JSON.parse(window.localStorage.getItem('app-shop-products') || '[]');
      const sales = JSON.parse(window.localStorage.getItem('app-shop-sales') || '[]');
      if (prods[0].stock === 9 && sales.length === 1) pass('shop checkout decrements stock + saves sale'); else fail('checkout failed stock=' + (prods[0] && prods[0].stock) + ' sales=' + sales.length);
      clickBtnText(doc.getElementById('productList'), 'Edit'); await tick(); setVal('pName', 'Test Bread Edited'); clickById('addProduct'); await tick();
      prods = JSON.parse(window.localStorage.getItem('app-shop-products') || '[]');
      if (prods[0].name === 'Test Bread Edited') pass('shop edit product works'); else fail('shop edit failed');
      clickBtnText(doc.getElementById('productList'), 'Delete'); await tick();
      prods = JSON.parse(window.localStorage.getItem('app-shop-products') || '[]');
      if (prods.length === 0) pass('shop delete product works'); else fail('shop delete failed');
    } else if (type === 'clinic') {
      setVal('ptName', 'Abebech Test'); setVal('ptAge', '34'); setVal('ptPhone', '0911000000'); setVal('ptCond', 'Flu'); clickById('addPatient'); await tick();
      let pats = JSON.parse(window.localStorage.getItem('app-clinic-patients') || '[]');
      if (pats.length === 1 && pats[0].name === 'Abebech Test') pass('clinic add patient persisted'); else fail('clinic add patient failed');
      setVal('search', 'Abebech'); await tick();
      if (doc.getElementById('patientList').textContent.includes('Abebech Test')) pass('clinic search patient works'); else fail('clinic search failed');
      setVal('apDate', '2026-12-10'); setVal('apTime', '09:30'); setVal('apReason', 'Checkup'); clickById('addAppt'); await tick();
      let appts = JSON.parse(window.localStorage.getItem('app-clinic-appts') || '[]');
      if (appts.length === 1 && appts[0].date === '2026-12-10') pass('clinic book appointment works'); else fail('clinic appointment failed: ' + JSON.stringify(appts));
      if (doc.getElementById('stPatients').textContent === '1' && doc.getElementById('stAppts').textContent === '1') pass('clinic stats correct'); else fail('clinic stats wrong patients=' + doc.getElementById('stPatients').textContent + ' appts=' + doc.getElementById('stAppts').textContent);
      clickBtnText(doc.getElementById('patientList'), 'Edit'); await tick(); setVal('ptName', 'Abebech Edited'); clickById('addPatient'); await tick();
      pats = JSON.parse(window.localStorage.getItem('app-clinic-patients') || '[]');
      if (pats[0].name === 'Abebech Edited') pass('clinic edit patient works'); else fail('clinic edit failed');
      clickBtnText(doc.getElementById('patientList'), 'Delete'); await tick();
      pats = JSON.parse(window.localStorage.getItem('app-clinic-patients') || '[]');
      if (pats.length === 0) pass('clinic delete patient works'); else fail('clinic delete failed');
    } else if (type === 'todo') {
      setVal('taskText', 'Buy milk'); clickById('addTask'); await tick();
      let tasks = JSON.parse(window.localStorage.getItem('app-todo-tasks') || '[]');
      if (tasks.length === 1) pass('todo add task works'); else fail('todo add failed');
      const cb = doc.querySelector('#taskList input[type="checkbox"]'); if (cb) { cb.checked = true; cb.dispatchEvent(new window.Event('change', { bubbles: true })); } await tick();
      tasks = JSON.parse(window.localStorage.getItem('app-todo-tasks') || '[]');
      if (tasks[0].done) pass('todo complete toggle works'); else fail('todo toggle failed');
      clickBtnText(doc.getElementById('taskList'), 'Delete'); await tick();
      tasks = JSON.parse(window.localStorage.getItem('app-todo-tasks') || '[]');
      if (tasks.length === 0) pass('todo delete works'); else fail('todo delete failed');
    } else {
      setVal('iTitle', 'Test Item'); setVal('iAmt', '42'); setVal('iNote', 'hello'); clickById('addItem'); await tick();
      let items = JSON.parse(window.localStorage.getItem('app-generic-items') || '[]');
      if (items.length === 1 && items[0].title === 'Test Item') pass('generic add item works'); else fail('generic add failed: ' + JSON.stringify(items).slice(0, 200));
      setVal('search', 'Test'); await tick();
      if (doc.getElementById('itemList').textContent.includes('Test Item')) pass('generic search works'); else fail('generic search failed');
      clickBtnText(doc.getElementById('itemList'), 'Delete'); await tick();
      items = JSON.parse(window.localStorage.getItem('app-generic-items') || '[]');
      if (items.length === 0) pass('generic delete works'); else fail('generic delete failed');
    }
    // persistence across reload: same localStorage reused in new DOM would need same storage; jsdom per-instance storage is fresh, so we only assert save() wrote (done above).
    window.close(); dom.window.close?.();
  } catch (e) { fail('jsdom functional test exception: ' + e.message + ' ' + (e.stack || '').slice(0, 500)); }
}
log(failed ? 'QUALITY TESTS FAILED — APK will not be built.' : 'ALL QUALITY TESTS PASSED (' + (man ? man.appType : '?') + ').');
fs.writeFileSync('test.log', lines.join('\n') + '\n');
await progress(lines.join('\n'));
process.exit(failed ? 1 : 0);

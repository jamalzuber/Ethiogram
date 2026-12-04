// Supabase Edge Function: builder (v18 — independent APK support)
// Source of truth after first redeploy. Deployed function was v17 (https webhook fix, 2026-12-04).
// v18 adds: /complete stores apkUrl+apkSize, /status returns apkUrl+apkSize, illegal-command guard on /ship.
// DB table: builder_ship (id text PK, title, description, target, status, deploy_url, apk_url, apk_size, gen_log, test_log, deploy_log, created_at)
// Until redeployed, APK delivery still works via GitHub Releases lookup in www/builder (tag = job id).
// Env: GITHUB_TOKEN (repo dispatch), BUILDER_SECRET (optional, must match client), SUPABASE_URL/SERVICE_ROLE auto via supabase-js.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const WEBHOOK_BASE = 'https://cpsfuapyvxmapqsonjrm.supabase.co/functions/v1/builder'; // hardcoded https — fixes http:/builder/ bug
const GITHUB_OWNER = 'jamalzuber';
const GITHUB_REPO = 'Ethiogram';

function illegalWhy(title: string, desc: string): string | null {
  const hay = `${title} ${desc}`.toLowerCase();
  if (/bypass.*(billing|telebirr|ethio telecom)|steal/.test(hay)) return 'Bypassing billing is not supported';
  if (/supers?port|super sport|dstv|pirat/.test(hay)) return 'Pirated live streams are not supported';
  return null;
}

async function dispatchShip(id: string, title: string, description: string, target: string) {
  const token = Deno.env.get('GITHUB_TOKEN') || '';
  const res = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      event_type: 'builder-ship',
      client_payload: { id, title, description, target, webhook: WEBHOOK_BASE },
    }),
  });
  if (!res.ok) throw new Error(`GitHub dispatch failed ${res.status} ${await res.text()}`);
}

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname.replace('/functions/v1/builder', '') || '/';
  const secret = Deno.env.get('BUILDER_SECRET') || '';
  if (secret && req.headers.get('x-builder-secret') !== secret && !['/ship', '/status'].includes(path)) {
    // /ship and /status are used by the standalone builder app without secret; keep them open, mutating routes need secret if set
    if (path !== '/ship' && path !== '/status') return new Response('unauthorized', { status: 401 });
  }

  if (path === '/ship' && req.method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
    const title = String(body.title || id).slice(0, 80);
    const description = String(body.description || '').slice(0, 500);
    const target = body.target === 'App' ? 'App' : 'Platform';
    if (!id) return Response.json({ error: 'id required' }, { status: 400 });
    const why = illegalWhy(title, description);
    if (why) {
      await supabase.from('builder_ship').upsert({ id, title, description, target, status: 'Failed', ship_status: 'failed', deploy_log: `unsupported: ${why}` });
      return Response.json({ error: why }, { status: 400 });
    }
    await supabase.from('builder_ship').upsert({
      id, title, description, target, status: 'Approved', ship_status: 'generating',
      deploy_url: '', apk_url: '', apk_size: '', gen_log: `generating ${new Date().toISOString()} job=`, test_log: '',
      deploy_log: `ship received ${new Date().toISOString()} — triggering builder runner (GitHub Actions)`,
    });
    try { await dispatchShip(id, title, description, target); } catch (e) {
      await supabase.from('builder_ship').update({ ship_status: 'failed', deploy_log: `dispatch failed: ${(e as Error).message}` }).eq('id', id);
      return Response.json({ error: 'dispatch failed' }, { status: 502 });
    }
    return Response.json({ status: 'generating', job: '' });
  }

  if (path === '/status') {
    const id = url.searchParams.get('id') || '';
    const { data } = await supabase.from('builder_ship').select('*').eq('id', id).single();
    if (!data) return Response.json({ error: 'not found' }, { status: 404 });
    return Response.json({
      shipStatus: data.ship_status, deployUrl: data.deploy_url || '', apkUrl: data.apk_url || '', apkSize: data.apk_size || '',
      rollbackUrl: '', deployLog: data.deploy_log || '', genLog: data.gen_log || '', testLog: data.test_log || '',
      status: data.status, backendJobId: '',
    });
  }

  if (path === '/progress' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || '');
    if (!id) return Response.json({ error: 'id required' }, { status: 400 });
    const phase = String(b.phase || 'generating');
    const log = String(b.log || '');
    const col = phase === 'testing' ? 'test_log' : 'gen_log';
    const { data } = await supabase.from('builder_ship').select(col).eq('id', id).single();
    const prev = data ? String(data[col] || '') : '';
    await supabase.from('builder_ship').update({ [col]: prev + `\n[${new Date().toISOString()}] ${log}` }).eq('id', id);
    return Response.json({ status: 'ok' });
  }

  if (path === '/complete' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || '');
    if (!id) return Response.json({ error: 'id required' }, { status: 400 });
    const deployUrl = String(b.deployUrl || '');
    const apkUrl = String(b.apkUrl || '');
    const apkSize = String(b.apkSize || '');
    const log = String(b.log || '');
    const { data } = await supabase.from('builder_ship').select('deploy_log').eq('id', id).single();
    if (!data) return Response.json({ error: 'not found' }, { status: 404 });
    await supabase.from('builder_ship').update({
      status: 'Done', ship_status: 'deployed', deploy_url: deployUrl,
      ...(apkUrl ? { apk_url: apkUrl } : {}), ...(apkSize ? { apk_size: apkSize } : {}),
      deploy_log: `${data.deploy_log || ''}\n${new Date().toISOString()} — deployed: ${deployUrl} ${log}`,
    }).eq('id', id);
    return Response.json({ status: 'deployed' });
  }

  if (path === '/fail' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || '');
    await supabase.from('builder_ship').update({ status: 'In progress', ship_status: 'failed', deploy_log: `${new Date().toISOString()} — failed: ${String(b.log || '')}` }).eq('id', id);
    return Response.json({ status: 'failed' });
  }

  return Response.json({ error: 'unknown route', path }, { status: 404 });
});

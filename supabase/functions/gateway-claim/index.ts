// Ethiogram v70-gateway Edge Function (self-contained; deploy with Verify JWT OFF).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function normalizePhone(raw: unknown): string | null {
  let s = String(raw || "").trim().replace(/[\s\-\(\)\.]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (s.startsWith("+")) {
    if (/^\+[1-9]\d{7,14}$/.test(s) && s.startsWith("+251")) return s;
    return null; // v70-gateway sends via Ethio Telecom SIM: +251 only
  }
  if (!/^\d+$/.test(s)) return null;
  if (/^0\d{9}$/.test(s)) return "+251" + s.slice(1);
  if (/^9\d{8}$/.test(s) || /^7\d{8}$/.test(s)) return "+251" + s;
  if (/^251\d{9}$/.test(s)) return "+" + s;
  return null;
}
function maskPhone(p: string): string {
  const s = String(p || "");
  if (s.length < 8) return s;
  return s.slice(0, 4) + "..." + s.slice(-4);
}
async function hashCode(phone: string, purpose: string, code: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${phone}:${purpose}:${code}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function adminClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY")!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(32);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => chars[n % chars.length]).join("");
}

function isServiceCaller(req: Request): boolean {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY") || "";
  if (!serviceKey) return false;
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s*/i, "").trim();
  const apikey = (req.headers.get("apikey") || "").trim();
  return token === serviceKey || apikey === serviceKey;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!isServiceCaller(req)) return json({ error: "Unauthorized" }, 401);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { body = {}; }
  const gateway_id = String(body.gateway_id || body.gatewayId || "default-gateway").trim().slice(0, 80) || "default-gateway";
  const admin = adminClient();
  const nowIso = new Date().toISOString();
  try {
    await admin.from("gateway_heartbeats").upsert({ gateway_id, last_seen: nowIso, status: "online" }, { onConflict: "gateway_id" });
  } catch (_) {}
  const { data: pending, error: selErr } = await admin.from("sms_queue").select("*").eq("status", "queued").gt("expires_at", nowIso).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (selErr) return json({ error: "Could not claim a job" }, 500);
  if (!pending) return json({ job: null, gateway_online: true });
  const { data: claimed, error: updErr } = await admin.from("sms_queue").update({ status: "sending", gateway_id, attempts: (pending.attempts || 0) + 1 }).eq("id", pending.id).eq("status", "queued").select("*").maybeSingle();
  if (updErr || !claimed) return json({ job: null, gateway_online: true });
  console.log(`gateway-claim ${gateway_id} job ${claimed.id}`);
  return json({ job: { id: claimed.id, phone: claimed.phone, code: claimed.code, message: claimed.message, purpose: claimed.purpose, expires_at: claimed.expires_at }, gateway_online: true });
});

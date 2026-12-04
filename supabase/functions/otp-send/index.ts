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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const apikey = req.headers.get("apikey") || "";
  if (!apikey) return json({ error: "Missing API key" }, 401);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const phone = normalizePhone(body.phone);
  if (!phone) return json({ error: "Invalid phone number" }, 400);
  const purpose = ["signup", "signin", "reset"].includes(String(body.purpose)) ? String(body.purpose) : "signin";
  const display_name = String(body.display_name || "").trim().slice(0, 60) || null;
  const username_hint = String(body.username || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 15) || null;
  const admin = adminClient();
  // rate limit: 2 per 5 min, 5 per hour per phone (generic 429, no enumeration)
  const nowMs = Date.now();
  const hourAgo = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const fiveAgo = new Date(nowMs - 5 * 60 * 1000).toISOString();
  const { count: hourCount } = await admin.from("sms_queue").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", hourAgo);
  if (hourCount && hourCount >= 5) return json({ error: "Too many code requests. Try again later." }, 429);
  const { count: recentCount } = await admin.from("sms_queue").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", fiveAgo);
  if (recentCount && recentCount >= 2) return json({ error: "Please wait a few seconds before requesting another code." }, 429);
  // supersede any still-pending code for this phone (single active code)
  await admin.from("sms_queue").update({ status: "expired", error: "superseded by new code" }).eq("phone", phone).in("status", ["queued", "sending"]).is("consumed_at", null);
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const code = String(100000 + (arr[0] % 900000));
  const code_hash = await hashCode(phone, purpose, code);
  const message = `Your Ethiogram code is ${code}. It expires in 5 minutes. Do not share it.`;
  const expires_at = new Date(nowMs + 5 * 60 * 1000).toISOString();
  const { data: row, error: insErr } = await admin.from("sms_queue").insert({
    phone, code, code_hash, message, purpose, status: "queued", expires_at, display_name, username_hint,
  }).select("id").single();
  if (insErr || !row) {
    console.log(`otp-send failed ${maskPhone(phone)} ${purpose} ${String(insErr?.message || insErr || "insert_failed").slice(0, 200)}`);
    return json({ error: "Could not request a code right now." }, 500);
  }
  let gateway_online = false;
  try {
    const { data: hb } = await admin.from("gateway_heartbeats").select("last_seen").order("last_seen", { ascending: false }).limit(1).maybeSingle();
    if (hb && hb.last_seen && (Date.now() - Date.parse(hb.last_seen)) < 90000) gateway_online = true;
  } catch (_) {}
  // cost log: gateway airtime only (~1 ETB). otp-verify stamps user_id on success.
  try {
    await admin.from("sms_usage").insert({ phone, purpose, provider: "ethio-telecom-gateway", cost_birr: 1.0, provider_cost_usd: 0.00617, queue_id: row.id });
  } catch (_) {}
  console.log(`otp-send queued ${maskPhone(phone)} ${purpose} gateway_online=${gateway_online}`); // NEVER log code/message/full phone
  return json({ status: "queued", id: row.id, expires_in: 300, gateway_online, v70_gateway: true });
});

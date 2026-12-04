// Ethiogram v72 Telegram OTP send Edge Function (self-contained; deploy with Verify JWT OFF).
// Creates 6-digit code like otp-send, stores hashed in sms_queue, then delivers via Telegram bot.
// Requires secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto), TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePhone(raw: unknown): string | null {
  let s = String(raw || "").trim().replace(/[\s\-\(\)\.]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (s.startsWith("+")) {
    if (/^\+[1-9]\d{7,14}$/.test(s) && s.startsWith("+251")) return s;
    return null;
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

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY")!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function sendTelegram(chatId: string, text: string, token: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: String(data?.description || res.status).slice(0, 200) };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e).slice(0, 200) };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const apikey = req.headers.get("apikey") || "";
  if (!apikey) return json({ error: "Missing API key" }, 401);

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  if (!token) return json({ error: "Telegram not configured" }, 503);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const phone = normalizePhone(body.phone);
  if (!phone) return json({ error: "Invalid phone number" }, 400);
  const purpose = ["signup", "signin", "reset"].includes(String(body.purpose)) ? String(body.purpose) : "signin";
  const display_name = String(body.display_name || "").trim().slice(0, 60) || null;
  const username_hint = String(body.username || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 15) || null;
  const linkToken = String(body.link_token || "").trim().slice(0, 64) || null;

  const admin = adminClient();

  // Rate limit same as otp-send
  const nowMs = Date.now();
  const hourAgo = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const fiveAgo = new Date(nowMs - 5 * 60 * 1000).toISOString();
  const { count: hourCount } = await admin.from("sms_queue").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", hourAgo);
  if (hourCount && hourCount >= 5) return json({ error: "Too many code requests. Try again later." }, 429);
  const { count: recentCount } = await admin.from("sms_queue").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", fiveAgo);
  if (recentCount && recentCount >= 2) return json({ error: "Please wait a few seconds before requesting another code." }, 429);

  // Look up Telegram linking
  let chatId: string | null = null;
  if (linkToken) {
    // link_token stored in telegram_links (see migration v72)
    const { data: link } = await admin.from("telegram_links")
      .select("chat_id,expires_at")
      .eq("link_token", linkToken)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (link?.chat_id) chatId = String(link.chat_id);
  }
  if (!chatId) {
    // fallback: lookup by phone if previously linked and not expired
    const { data: phoneLink } = await admin.from("telegram_links")
      .select("chat_id")
      .eq("phone", phone)
      .order("linked_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (phoneLink?.chat_id) chatId = String(phoneLink.chat_id);
  }
  if (!chatId) {
    return json({ error: "Telegram not linked. Open the bot link and tap Start first, then request the code again.", need_link: true }, 422);
  }

  // supersede pending
  await admin.from("sms_queue").update({ status: "expired", error: "superseded by new code" }).eq("phone", phone).in("status", ["queued", "sending"]).is("consumed_at", null);

  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const code = String(100000 + (arr[0] % 900000));
  const code_hash = await hashCode(phone, purpose, code);
  const message = `Your Ethiogram code is ${code}. It expires in 5 minutes. Do not share it.`;
  const expires_at = new Date(nowMs + 5 * 60 * 1000).toISOString();

  const { data: row, error: insErr } = await admin.from("sms_queue").insert({
    phone, code, code_hash, message, purpose, status: "sending", expires_at, display_name, username_hint,
    // delivery channel fields (added in v72, nullable for backward compat)
  }).select("id").single();
  if (insErr || !row) {
    console.log(`telegram-otp-send failed ${maskPhone(phone)} ${String((insErr as any)?.message || insErr || "insert_failed").slice(0, 200)}`);
    return json({ error: "Could not request a code right now." }, 500);
  }

  // deliver
  const sent = await sendTelegram(chatId, message, token);
  if (!sent.ok) {
    await admin.from("sms_queue").update({ status: "failed", error: sent.error || "telegram_failed" }).eq("id", row.id);
    console.log(`telegram-otp-send delivery failed ${maskPhone(phone)} ${sent.error}`);
    return json({ error: "Could not reach your Telegram. Make sure you started the bot, then try again.", need_link: true }, 422);
  }
  await admin.from("sms_queue").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", row.id);
  try {
    await admin.from("sms_usage").insert({ phone, purpose, provider: "telegram-bot", cost_birr: 0, provider_cost_usd: 0, queue_id: row.id });
  } catch (_) {}

  console.log(`telegram-otp-send queued ${maskPhone(phone)} ${purpose} channel=telegram`);
  return json({ status: "queued", id: row.id, expires_in: 300, telegram: true, channel: "telegram" });
});

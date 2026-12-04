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
  const code = String(body.code || "").trim();
  if (!phone || !/^\d{6}$/.test(code)) return json({ error: "Invalid or expired code" }, 401);
  const purpose = ["signup", "signin", "reset"].includes(String(body.purpose)) ? String(body.purpose) : "signin";
  const admin = adminClient();
  const generic = () => json({ error: "Invalid or expired code" }, 401);
  // reset must not create an account: check existence first, generic failure if none
  const digits = phone.replace(/[^0-9]/g, "");
  const synthEmail = `phone_${digits}@ethiogram.local`;
  async function findUser(): Promise<{ id: string; email: string } | null> {
    for (let page = 1; page <= 20; page++) {
      const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page, per_page: 1000 });
      if (listErr || !list?.users?.length) return null;
      const found = list.users.find((u: { email?: string; phone?: string }) => u.email === synthEmail || u.phone === phone);
      if (found) return { id: found.id, email: found.email || synthEmail };
      if (list.users.length < 1000) return null;
    }
    return null;
  }
  if (purpose === "reset") {
    const existing = await findUser();
    if (!existing) return generic();
  }
  const nowIso = new Date().toISOString();
  const { data: row, error: selErr } = await admin.from("sms_queue").select("*").eq("phone", phone).in("status", ["queued", "sending", "sent"]).is("consumed_at", null).gt("expires_at", nowIso).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (selErr || !row) return generic();
  if ((row.verify_attempts || 0) >= 5) {
    await admin.from("sms_queue").update({ status: "expired", error: "too many verify attempts" }).eq("id", row.id);
    return generic();
  }
  const candidate = await hashCode(phone, purpose, code);
  const stored = String(row.code_hash || "");
  if (!timingSafeEqual(candidate, stored)) {
    const n = (row.verify_attempts || 0) + 1;
    await admin.from("sms_queue").update({ verify_attempts: n, status: n >= 5 ? "expired" : row.status }).eq("id", row.id);
    try { await admin.from("otp_attempts").insert({ queue_id: row.id, phone, ok: false }); } catch (_) {}
    return generic();
  }
  // success: single use
  await admin.from("sms_queue").update({ consumed_at: nowIso, verify_attempts: (row.verify_attempts || 0) + 1 }).eq("id", row.id);
  try { await admin.from("otp_attempts").insert({ queue_id: row.id, phone, ok: true }); } catch (_) {}
  // find or create auth user (signup/signin auto-create like v66; reset never creates)
  let userId: string | null = null;
  let userEmail: string | null = null;
  let created = false;
  if (purpose === "reset") {
    const existing = await findUser();
    if (!existing) return generic();
    userId = existing.id; userEmail = existing.email;
  } else {
    const fresh = await findUser();
    if (fresh) { userId = fresh.id; userEmail = fresh.email; }
    if (!userId) {
      const displayName = row.display_name || "New member";
      const username = row.username_hint || "user";
      const { data: createdData, error: createErr } = await admin.auth.admin.createUser({
        email: synthEmail, password: randomPassword(), email_confirm: true,
        phone, phone_confirm: true,
        user_metadata: { display_name: displayName, username, phone },
        app_metadata: { provider: "phone-gateway" },
      });
      if (!createErr && createdData?.user?.id) {
        userId = createdData.user.id; userEmail = createdData.user.email || synthEmail; created = true;
      } else {
        // fallback: phone provider may be disabled — create with email only (phone in metadata).
        const { data: retryData, error: retryErr } = await admin.auth.admin.createUser({
          email: synthEmail, password: randomPassword(), email_confirm: true,
          user_metadata: { display_name: displayName, username, phone },
          app_metadata: { provider: "phone-gateway" },
        });
        if (!retryErr && retryData?.user?.id) {
          userId = retryData.user.id; userEmail = retryData.user.email || synthEmail; created = true;
        } else {
          const again = await findUser();
          if (again) { userId = again.id; userEmail = again.email; }
          else { console.log(`otp-verify user create failed ${maskPhone(phone)} ${purpose}`); return generic(); }
        }
      }
    }
  }
  if (!userId || !userEmail) return generic();
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: userEmail });
  const token_hash = (linkData as any)?.properties?.hashed_token || (linkData as any)?.hashed_token || null;
  if (linkErr || !token_hash) {
    console.log(`otp-verify generateLink failed ${maskPhone(phone)} ${String((linkErr as any)?.message || linkErr || "no_token").slice(0, 200)}`);
    return json({ error: "Verification failed" }, 500);
  }
  try { await admin.from("sms_usage").update({ user_id: userId }).eq("queue_id", row.id); } catch (_) {}
  console.log(`otp-verify success ${maskPhone(phone)} ${purpose} created=${created}`); // NEVER log code/token
  return json({ status: "verified", token_hash });
});

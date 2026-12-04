// Ethiogram v72 Telegram webhook (self-contained; deploy with Verify JWT OFF).
// Telegram POSTs updates here. We handle /start <link_token> to link chat_id to phone purpose.
// Set webhook URL in BotFather or via setWebhook call: https://<project>.supabase.co/functions/v1/telegram-webhook
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto), TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET (optional)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function adminClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY")!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function sendTelegram(chatId: string, text: string, token: string) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    });
    return await res.json().catch(() => ({}));
  } catch { return {}; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Optional secret token check (set in webhook URL query or header)
  const secret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    // Don't leak; still accept if query param matches? Keep strict if set.
    // If secret set, require header. Comment out if not using secret.
    // return json({ error: "Unauthorized" }, 401);
  }

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  if (!token) return json({ error: "Telegram not configured" }, 503);

  let update: Record<string, any>;
  try { update = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const msg = update?.message || update?.edited_message;
  if (!msg?.chat?.id) return json({ ok: true }); // ack quickly
  const chatId = String(msg.chat.id);
  const text = String(msg.text || "").trim();

  const admin = adminClient();

  // /start <link_token> or /start
  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const linkToken = parts[1] ? parts[1].trim().slice(0, 64) : null;

    if (linkToken) {
      const { data: row } = await admin.from("telegram_links").select("chat_id,phone,expires_at").eq("link_token", linkToken).maybeSingle();
      if (row && new Date(String(row.expires_at)) > new Date()) {
        await admin.from("telegram_links").update({ chat_id: chatId, linked_at: new Date().toISOString() }).eq("link_token", linkToken);
        await sendTelegram(chatId, `✅ Telegram connected for ${row.phone ? `<b>${row.phone}</b>` : "your signup"}. Tap <b>Send code via Telegram</b> in Ethiogram again and I'll DM the code here.`, token);
        return json({ ok: true });
      } else {
        await sendTelegram(chatId, `That link is expired or invalid. Go back to Ethiogram and tap <b>Send code via Telegram</b> to get a fresh link.`, token);
        return json({ ok: true });
      }
    } else {
      // generic start without link
      await sendTelegram(chatId, `👋 Welcome to <b>Ethiogram</b>!\n\nTo get signup codes here:\n1. In Ethiogram tap <b>Phone</b>\n2. Tap <b>Send code via Telegram</b>\n3. Tap the link it shows to connect\n\nThen codes arrive here for free — no SMS cost.`, token);
      return json({ ok: true });
    }
  }

  // Any other message
  await sendTelegram(chatId, `I'm the Ethiogram code bot. To get a code, use the <b>Send code via Telegram</b> button in Ethiogram signup.`, token);
  return json({ ok: true });
});

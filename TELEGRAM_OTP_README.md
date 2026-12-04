# Ethiogram Telegram OTP — v72

Free alternative to SMS: phone signup sends 6-digit code in Telegram DM instead of Ethio Telecom SMS.

## Flow

1. User in Ethiogram: Phone pane → enters phone → taps **Send code via Telegram**
2. App calls `telegram-otp-send`:
   - If not linked, returns `need_link: true` + a `link_token` (also creates row in `telegram_links`, 10 min expiry)
   - App shows: "Tap to connect Telegram: https://t.me/<BOT_USERNAME>?start=<link_token>"
3. User taps link → Telegram opens bot → taps Start
4. Telegram POSTs `/start <link_token>` to `telegram-webhook` → stores `chat_id` against that token, replies "connected"
5. User returns to Ethiogram → calls `telegram-otp-send` again (or auto-resume) → Edge generates code, hashes, inserts into `sms_queue` (`status:sending`), calls `https://api.telegram.org/bot<TOKEN>/sendMessage` → `status:sent`
6. User types code in existing 6-digit OTP boxes → `otp-verify` (unchanged) verifies hash, returns `token_hash` → session created

Fallback: if Telegram not linked after 2 tries, app still offers existing SMS gateway (`otp-send`) button. Rate limits unchanged (5/hr, 2/5min per phone).

## Secrets needed (Edge Functions only, never in repo/frontend)

- `TELEGRAM_BOT_TOKEN` — from @BotFather after `/newbot` (format: `123456:ABC-DEF...`)
- `TELEGRAM_BOT_USERNAME` — username ending in `bot` (e.g. `ethiogram_bot`)
- `TELEGRAM_WEBHOOK_SECRET` — optional random string, set same in webhook URL header

Set via Supabase Dashboard → Edge Functions → Secrets, or `supabase secrets set`.

## Files in this branch

- `supabase/migrations/v72-telegram-otp.sql` — `telegram_links` table + RLS deny + helper
- `supabase/functions/telegram-otp-send/index.ts` — send function (Verify JWT OFF)
- `supabase/functions/telegram-webhook/index.ts` — webhook handler (Verify JWT OFF)
- `config.js` — add `TELEGRAM_BOT_USERNAME` (browser-safe, not secret)
- `FRONTEND_TELEGRAM_OTP_PATCH.md` — exact JS/HTML changes to apply to `app-v70.js` / `index.html` (next version file, e.g. `app-v72.js`)

## Deploy steps (owner taps required)

1. Run `v72-telegram-otp.sql` in Supabase SQL Editor (project `cpsfuapyvxmapqsonjrm`)
2. `supabase functions deploy telegram-otp-send --no-verify-jwt` (and webhook) — or Dashboard deploy
3. Set webhook: `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://cpsfuapyvxmapqsonjrm.supabase.co/functions/v1/telegram-webhook"` (+ secret token header if using)
4. Apply frontend patch → build → Cloudflare Pages deploy via GitHub Actions (existing builder)
5. Test: create test bot, link, request code, verify received in <5s, verify in app

## Cost

Telegram Bot API free. vs SMS ~1 ETB/code gateway airtime (v70). Saves ~111 birr per code vs Twilio earlier estimate when not using spare SIM.

## Security notes

- Code hashed (SHA-256 phone:purpose:code) like v70, 5 min expiry, 5 attempts, single use via `otp-verify`
- `telegram_links` RLS deny all for anon/authenticated — only service_role (Edge) accesses
- Bot token never in frontend/git — Edge env only, same pattern as `SUPABASE_SERVICE_ROLE_KEY`
- Users must `/start` bot first (Telegram privacy rule: bot cannot DM user who hasn't started it)

## What was inspected (2026-12-04)

Repo `jamalzuber/Ethiogram` @ `main`: `index.html` loads `app-v70.js`, auth dialog has Phone + OTP panes (6 boxes). `app-v70.js` § "v70 phone OTP helpers" calls `otp-send` then `otp-verify` returning magiclink `token_hash`. Edge functions `otp-send/index.ts` and `otp-verify/index.ts` already implement hashed queue in `sms_queue` with Ethio Telecom spare-phone gateway delivery. No `signInWithOtp` (Supabase Auth phone provider) used — custom queue. So Telegram reuses same `sms_queue` + `otp-verify` unchanged, only delivery channel swaps.

# Frontend patch — Telegram OTP (append to app-v72.js, merge into next version)

> Do NOT edit `app-v70.js` on main. Copy `app-v70.js` → `app-v72.js`, then apply below, point `index.html` to `app-v72.js?v=ethiogram-v72`.
> This patch adds a second delivery choice without breaking existing SMS gateway.

## config.js — add username (browser-safe)

```js
window.ETHIOGRAM_CONFIG = {
  SUPABASE_URL: "https://cpsfuapyvxmapqsonjrm.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_0pdt7APRn5fyzMiPX7vqHw_V2aGhc8o",
  VAPID_PUBLIC_KEY: "BJQW93fEQxlZv-fk3beknAsXqNP7cEmHyQyQqapBUv9MB1Z1jJXhkOfsom4QSeZqkJJ1thPbbBfSUgQXDUwnctA",
  TELEGRAM_BOT_USERNAME: "ethiogram_bot", // replace with @BotFather username (no @)
};
```

## index.html — add Telegram button in #auth-phone-pane

Inside `<div id="auth-phone-pane" hidden>`, after phone hint paragraph, add:

```html
<button id="auth-telegram-btn" type="button" class="button button-secondary full">Send code via Telegram (free)</button>
<a id="telegram-link" href="#" target="_blank" rel="noopener" hidden>Tap to connect Telegram</a>
<p id="telegram-link-hint" class="field-hint" hidden>Tap the link, press Start in Telegram, then come back and tap Send code via Telegram again.</p>
```

## Styles (styles.css) — optional polish

```css
#telegram-link{display:block;text-align:center;margin-top:.5rem;font-weight:600}
#auth-telegram-btn{margin-top:.5rem}
```

## app-v72.js — behavior (add near sendPhoneOtp)

State: `state.telegramLinkToken = null;`

`sendPhoneOtp(channel = 'sms')`:
- If channel === 'telegram':
  - POST to `/functions/v1/telegram-otp-send` with `{phone, purpose, display_name, username, link_token: state.telegramLinkToken}`
  - If `need_link` and `link_token` returned: show `#telegram-link` = `https://t.me/${BOT_USERNAME}?start=${link_token}`, show hint, keep button. Do NOT advance to OTP pane yet.
  - If queued: advance to OTP pane exactly like SMS path, message = "Code sent to your Telegram — enter 6 digits here."
- If channel === 'sms': existing `otp-send` call unchanged.

Button wiring:

```js
on('#auth-telegram-btn','click', async ()=>{ await sendPhoneOtp('telegram'); });
on('#auth-submit','click', ...) // keep existing; no change to verifyPhoneOtp (still calls otp-verify)
```

`setAuthMethod('phone')` help text: when phone pane visible, show "We can send the code by SMS or free in Telegram." Keep existing SMS default if Telegram not configured (bot username empty → hide button).

## Verify

- Unlinked: tapping Telegram button shows t.me link, no code yet
- After Start: same button now delivers code to Telegram in <5s, `sms_queue.status=sent`
- Typing code → `otp-verify` succeeds → session (same as SMS flow)
- If Telegram delivery fails: show "Could not reach your Telegram. Try SMS instead." and keep SMS button visible

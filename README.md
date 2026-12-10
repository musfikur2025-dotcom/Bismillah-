# বিসমিল্লাহ এজেন্ট · Bismillah Agent (Personal AI / Jarvis PWA)

Next.js 15 + TypeScript + Tailwind · Gemini 2.5 Flash (function calling) · SQLite memory · PWA

## 1) Free Gemini API key · ফ্রি Gemini API কী
1. Open https://aistudio.google.com/apikey and sign in with Google. (গুগল অ্যাকাউন্ট দিয়ে লগইন করুন)
2. Click **Create API key** → choose/create a project → **copy** the key. (কী কপি করুন)
3. Free tier has daily/minute limits — enough for personal use.

## 2) Run locally · লোকালি চালান
```bash
npm install
cp .env.example .env.local     # Windows: copy .env.example .env.local
# edit .env.local → set GEMINI_API_KEY and APP_PASSCODE
npm run dev                    # open http://localhost:3000
```
Production: `npm run build && npm start`

## 3) Use on your phone · ফোনে ব্যবহার
Microphone + "Install app" need **HTTPS** (except on localhost). Best free options:
- **Home PC/laptop + Cloudflare Tunnel (free):** `cloudflared tunnel --url http://localhost:3000` → open the https link on your phone. Keeps your SQLite memory permanently.
- **Tailscale Funnel (free):** `tailscale funnel 3000`.
- **Vercel (free, easiest):** push to GitHub → import on vercel.com → add env vars. ⚠️ Vercel's disk is temporary, so SQLite memory/tasks **reset**. For permanent memory on Vercel, switch the DB to Turso/Neon; or use Render/Railway/Fly with a persistent disk (set `DB_PATH` to the disk).

Install: Android Chrome → ⋮ → *Install app*. iPhone Safari → Share → *Add to Home Screen*.
Always set `APP_PASSCODE` when your agent is on the internet — it can send emails.

## 4) Google Gmail + Calendar (optional) · গুগল সংযোগ
1. https://console.cloud.google.com → new project → enable **Gmail API** and **Google Calendar API**.
2. OAuth consent screen → External → add your Gmail as **Test user**.
3. Credentials → Create **OAuth client ID** (Web) → Redirect URI: `http://localhost:3000/api/google/callback` (or `https://YOUR-DOMAIN/api/google/callback`).
4. Put ID/secret/redirect in `.env.local`, restart, tap the **G** button in the app. Without this, tools run in demo mode.

## 5) Webhook (n8n / Make / Zapier)
Create a Webhook trigger, paste its URL into `WEBHOOK_URL`. The agent POSTs `{event, payload, ts, source}`. Branch on `event` in your workflow.

## Notes
- Reminders pop up (notification + voice) while the app is open; true background push needs a Web Push server (not included).
- Voice: Chrome/Edge/Android and Safari iOS 14.5+. Bengali voice depends on the device having a bn-BD voice installed.

# SI — Go-live checklist

Everything in the code is built and tested. What remains needs **your** accounts, identity and decisions.
Work top to bottom; each step says how long it takes and how to confirm it worked.

## A. Before going online (on your PC)
- [ ] **Keys** (10 min): double-click `set-keys.bat` and add your **Gemini** (`AIza…`) and **Tavily** (`tvly-…`) keys, then double-click `check-keys.bat`. Everything you've set shows ✅.
- [ ] **Delete the 2 extra DeepSeek keys** created by mistake (platform.deepseek.com → API keys). Keep your main one.
- [ ] **Top up DeepSeek** with some starting balance; `check-keys` warns if it is empty.
- [ ] **Your details**: set `LEGAL_NAME` and `CONTACT_EMAIL` in `.env`. They appear on Terms, Privacy, Refunds and in the API docs.
- [ ] **Legal review**: have a lawyer in your country read `/terms`, `/privacy` and `/refunds` (they are written to match SI exactly, but laws differ by country).
- [ ] **Smoke test**: `npm run smoke` → **28 passed, 0 failed**.

## B. Put it online (about 1 hour) — follow `docs/DEPLOY.md`
- [ ] Install Git, push the code to a **private** GitHub repository
- [ ] **Neon** database → `DATABASE_URL`
- [ ] **Railway** hosting (deploys from GitHub using the Dockerfile) and add all variables from `.env.example`
- [ ] **Domain** (e.g. `si-ai.com`) connected; `APP_URL=https://your-domain`
- [ ] **Resend** email with your domain verified → real password-reset and invite emails
- [ ] **Google sign-in** (optional): redirect URI `https://your-domain/api/auth/google/callback`
- [ ] `https://your-domain/api/health` shows `"ok": true`
- [ ] Run the smoke test **against the live site**: `node scripts/smoke-test.mjs https://your-domain`

## C. Turn on payments — follow `docs/PAYMENTS.md`
- [ ] Lemon Squeezy store + products: Plus ($8/$80), Pro ($20/$200), Team per seat ($15/$150)
- [ ] Webhook `https://your-domain/api/webhooks/lemonsqueezy` with all `subscription_*` events
- [ ] Test purchase in **test mode** (card 4242 4242 4242 4242), check the plan changes in SI, then cancel in *Manage billing*
- [ ] Test a **team** purchase with 2 seats and an invite
- [ ] Submit the store for review, then switch to **live mode**

## D. Operations
- [ ] **Uptime monitor** (UptimeRobot, free) on `/api/health`, with alerts to your email or Telegram
- [ ] **Admin**: sign in with your `ADMIN_EMAILS` address, confirm your email, and open `/admin`
- [ ] **Backups**: in Neon, check point-in-time restore is on
- [ ] **Install the app** on your phone (Chrome → menu → *Install app*; iPhone Safari → Share → *Add to Home Screen*)
- [ ] When traffic grows: add **Upstash Redis** (`UPSTASH_REDIS_REST_URL/TOKEN`), then increase Railway replicas

## E. Before every update
1. `npm run typecheck`
2. `npm run build`
3. `npm run smoke` (locally), push to GitHub, then `node scripts/smoke-test.mjs https://your-domain` once deployed

## Useful commands
| Command | What it does |
|---|---|
| `start.bat` / `stop.bat` | Run SI on your PC |
| `set-keys.bat` | Safely add Gemini/Tavily keys |
| `check-keys.bat` / `npm run check-keys` | Test every service key |
| `npm run smoke` | Full feature test (28 checks) |
| `npm run load-test -- 200` | Simulate 200 people chatting at once (use with `scripts/mock-ai.mjs` to avoid AI costs) |
| `npm run dev` | Development mode with instant reload |

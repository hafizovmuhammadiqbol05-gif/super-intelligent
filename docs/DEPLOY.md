# Putting SI online

This takes about an hour the first time. You'll create a few accounts; each step says why.
Recommended setup: **Railway** (runs the app) + **Neon** (database) + **your own domain**.
Expected cost at the start: about **$5–10/month** plus the AI usage you pay DeepSeek.

---

## Step 0 — Install Git and put the code on GitHub
Hosting services deploy from GitHub, and Git keeps every version of your code safe.
1. Install Git from https://git-scm.com/download/win (keep the default options).
2. Create a free account at https://github.com and a **private** repository named `si`.
3. In the project folder run:
   ```bash
   git init
   git add .
   git commit -m "SI platform"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/si.git
   git push -u origin main
   ```
   `.env`, the local database and logs are excluded by `.gitignore`, so your secrets are **not** uploaded.

## Step 1 — Database (Neon)
1. Sign up at https://neon.tech and create a project (pick the region closest to most of your users).
2. Copy the **connection string** (starts with `postgres://`, ends with `?sslmode=require`). That is `DATABASE_URL`.
3. Neon backs up automatically and can restore to any moment in the recent past (*Branches → Restore*).
SI creates all its tables on first start.

## Step 2 — Hosting (Railway)
1. Sign up at https://railway.com with your GitHub account.
2. *New Project → Deploy from GitHub repo →* pick `si`. Railway finds the `Dockerfile` automatically.
3. Open the service → **Variables** and add (see `.env.example` for all options):

   | Variable | Value |
   |---|---|
   | `APP_URL` | `https://your-domain.com` (or the Railway URL at first) |
   | `DATABASE_URL` | from Neon |
   | `SESSION_SECRET` | a random string of 48+ characters (run `node -e "console.log(require('crypto').randomBytes(36).toString('base64'))"`) |
   | `DEEPSEEK_API_KEY` | your key |
   | `ADMIN_EMAILS` | your email |
   | `LEGAL_NAME`, `CONTACT_EMAIL` | your name/company and support email (shown on legal pages) |
   | `RESEND_API_KEY`, `EMAIL_FROM` | from Step 4 |
   | Lemon Squeezy variables | from `docs/PAYMENTS.md` |

4. *Settings → Networking → Generate Domain* gives you a temporary `*.up.railway.app` address.
5. *Settings → Healthcheck Path:* `/api/health`, so Railway only switches to a new version once it is healthy.

Because `APP_URL` starts with `https://`, SI **refuses to start** if `DATABASE_URL`, `SESSION_SECRET` or `DEEPSEEK_API_KEY` is missing. That is intentional: it stops it from running insecurely.

Every `git push` to `main` now deploys automatically.

## Step 3 — Your domain
1. Buy a domain (for example at Cloudflare Registrar, Namecheap or Porkbun): roughly $10–15/year for `.com`.
2. In Railway: *Settings → Networking → Custom Domain* → enter it and add the DNS record it shows at your registrar.
3. HTTPS certificates are issued automatically. Update `APP_URL` to the new domain.

## Step 4 — Email (Resend)
1. Sign up at https://resend.com, add your domain and add the DNS records it shows (so emails don't land in spam).
2. Create an API key → `RESEND_API_KEY`. Set `EMAIL_FROM` to e.g. `SI <hello@your-domain.com>`.

## Step 5 — Google sign-in (optional)
Google Cloud Console → *APIs & Services → Credentials → Create OAuth client (Web)*.
Authorized redirect URI: `https://your-domain.com/api/auth/google/callback`.
Put the ID and secret in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

## Step 6 — Payments
Follow `docs/PAYMENTS.md`. The webhook URL is `https://your-domain.com/api/webhooks/lemonsqueezy`.

## Step 7 — Monitoring
- **Uptime:** free account at https://uptimerobot.com → monitor `https://your-domain.com/api/health` every 5 minutes, with email/Telegram alerts.
- **Errors:** server and browser errors appear in Railway → *Deployments → Logs* as JSON lines; search for `"level":"error"`.
- **Costs and users:** `https://your-domain.com/admin`.

## Launch checklist
- [ ] `/api/health` shows `"ok": true, "database": true, "aiConfigured": true`
- [ ] Sign up, confirm the email (real email arrives), log out, log in, reset password
- [ ] Send messages in Fast and Deep Think
- [ ] Test purchase in Lemon Squeezy **test mode**, then cancel from *Manage billing*
- [ ] `/terms`, `/privacy`, `/refunds` show your real name and contact email (have a lawyer check them)
- [ ] `/admin` opens with your verified email
- [ ] Uptime monitor is green
- [ ] Switch Lemon Squeezy to live mode after their store review

## Growing later
| People using SI at the same moment | What to change |
|---|---|
| up to ~2,000 | nothing: one Railway service + Neon |
| ~2,000–20,000 | raise Railway replicas to 2–5, move rate limits to Redis (Upstash), use Neon's pooled connection string |
| 100,000+ | autoscaling, read replicas, a second AI provider for failover |

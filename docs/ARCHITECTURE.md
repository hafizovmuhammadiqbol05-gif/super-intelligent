# SI Architecture

## How a message flows
```
Browser (React)                      SI server (Next.js, Node)                 DeepSeek
  ├─ POST /api/chat  ───────────────► 1. Validate input (zod)
  │   {conversationId, content, mode}  2. Identify user (signed cookie)
  │                                   3. Rate limit (per user + per IP)
  │                                   4. Save user message ─► PostgreSQL
  │                                   5. Load history from DB
  │                                   6. Stream request ─────────────────────► model
  ◄── live text (server-sent events) ◄ 7. Forward tokens as they arrive ◄──────
                                      8. Save reply + token usage ─► PostgreSQL
```
Principles:
- **The server never trusts the browser.** History, ownership and limits are all checked server-side.
- **Your API key never leaves the server.**
- **No state lives in server memory** except rate limits (moving to Redis when we run several servers), so you can scale by adding servers behind a load balancer.

## Data model
- `users`: everyone, anonymous until they sign up (Phase 2). Holds `plan`: free, plus or pro.
- `conversations`: belong to a user.
- `messages`: belong to a conversation; assistant messages store the model and its reasoning.
- `usage_events`: tokens used per AI call. Powers cost tracking and plan limits (Phase 3).

## Accounts and security
- **Guests first:** every visitor can chat immediately as a guest. Signing up upgrades the guest in place, and logging in moves guest chats into the account, so nothing is lost.
- **Sessions:** the cookie holds a random 256-bit token; only its SHA-256 hash is stored. Sessions can be revoked, and are revoked on password change, reset and account deletion.
- **Passwords:** hashed with scrypt (memory-hard). Wrong-password responses take the same time whether or not the email exists.
- **Brute-force protection:** login is limited per IP and per email; sign-up, reset and forgot-password are rate limited.
- **Password reset and email verification:** one-time hashed tokens (1 hour and 7 days), sent through Resend.
- **Google sign-in:** OAuth 2.0 with state and PKCE. Linking to an existing unverified email drops its password, which blocks account pre-hijacking.
- **Account deletion:** removes the user and all their data (needed for GDPR and app stores).

| Endpoint | Purpose |
|---|---|
| `GET /api/auth/me` | Current user, and whether Google sign-in is available |
| `POST /api/auth/signup` · `login` · `logout` | Email accounts |
| `POST /api/auth/forgot` · `reset` · `GET verify` | Password reset and email confirmation |
| `GET /api/auth/google` → `/callback` | Google sign-in |
| `PATCH/POST/DELETE /api/account` · `POST /api/account/password` | Profile, resend verification, delete account, change password |

## Plans, limits and costs
- **One file controls pricing and limits:** `src/lib/plans.ts` (Guest, Free, Plus, Pro). The server enforces it, and the pricing screen reads the same file, so they never disagree.
- **Daily quotas per mode** (Fast / Deep Think) reset at 00:00 UTC. Each message is counted *before* the AI runs, so pressing Stop can't dodge the limit. If the AI fails without producing anything, the message is refunded.
- **Context length and message size** also scale with the plan.
- **Cost tracking:** every reply stores its token counts and cost (`usage_events.cost_micros`, in millionths of a dollar). Model prices live in `src/lib/pricing.ts`; check them against DeepSeek's official page.
- **Admin dashboard** (`/admin`): AI cost, cost per message, messages, active users, accounts, paying users, monthly revenue, a daily chart, top users by cost, and user search with plan changes. Access requires an email in `ADMIN_EMAILS` that is **verified**.
- Known limit: two messages sent at the very same instant can both pass the final quota check. The per-minute rate limit keeps this to at most one extra message.

## Scaling plan
| Users at the same moment | Setup |
|---|---|
| Up to about 2,000 | 1 server + managed Postgres (Neon or Supabase) |
| Up to about 20,000 | 3–5 servers behind a load balancer, Redis for rate limits, Postgres connection pooling |
| 100,000 and up | Autoscaling containers, read replicas, a queue for long tasks, several AI providers for failover |

## Roadmap
- [x] **Phase 1 — Foundation:** Next.js + TypeScript, PostgreSQL, server-side history, sessions, rate limiting, health check
- [x] **Phase 2 — Accounts:** email + Google sign-in, upgrade anonymous history, profile and settings
- [x] **Phase 3 — Plans and limits:** Free, Plus and Pro quotas, usage metering, admin cost dashboard
- [x] **Phase 4 — Public launch (code):** legal pages, security headers + CSP, production config checks, self-hosted fonts, SEO, error logging, Docker image. *Deploying is a guided manual step: see `docs/DEPLOY.md`.*
- [x] **Phase 5 — Payments:** Lemon Squeezy subscriptions (monthly/yearly), webhooks, customer portal, cancel-on-delete. *Needs your store keys: see `docs/PAYMENTS.md`.*
- [x] **Phase 6a — Capabilities:** chat with files (PDF, Word, text, code, CSV; text extracted server-side, per-plan size limits), 7 specialist assistants (`src/lib/assistants.ts`), personalization (about me + response style), read aloud, drag-and-drop
- [x] **Phase 6b — Web search** (Tavily): 🌐 toggle, inline [1] citations, source cards, per-plan daily searches, graceful fallback. *Needs `TAVILY_API_KEY`.*
- [x] **Phase 6c — Images** (Google Gemini): photos understood (description + full text transcription, then normal chat), 🎨 image creation with shape picker, private image storage, download, per-plan daily limits. *Needs `GEMINI_API_KEY`.*
- [x] **Phase 7a — Installable app (PWA):** manifest, icons (incl. maskable + Apple), service worker (instant start, offline screen, API never cached), Install button, iPhone instructions
- [x] **Phase 7c — Public developer API:** OpenAI-compatible `/api/v1/chat/completions` (+ streaming) and `/api/v1/models`, hashed `si_live_` keys managed in Settings, per-key rate limits, plan limits, docs at `/developers`
- [x] **Phase 7b — Team workspaces:** create a team, email invites (bound to the invited address), owner/admin/member roles, per-seat Lemon Squeezy billing (quantity = seats), seat enforcement, members get the Team plan automatically
- [x] **Phase 7d — Scale & reliability:** shared rate limits via Upstash Redis (memory fallback), automatic housekeeping every 6h, tuned DB pool with query timeouts, AI connect/idle timeouts, richer `/api/health`, load-test tooling (`scripts/load-test.mjs` + `scripts/mock-ai.mjs`)

- [x] **Final — Launch readiness:** permanent 28-check smoke test (`npm run smoke`), dependency audit (0 vulnerabilities), go-live checklist (`docs/LAUNCH.md`)

## Measured capacity (load test, Dec 2026)
One SI server on a home Windows PC with the embedded development database, mock AI replying in ~2 s:

| Simultaneous chats | Completed | First words (median) | Full answer (median) |
|---|---|---|---|
| 50 | 50/50 | 0.5 s | 3.6 s |
| 200 | 200/200 | 1.5 s | 4.6 s |
| 500 | 495/500 | 3.4 s | 7.2 s |

"Simultaneous chats" means answers being written at the same instant. Since people read and type between messages, one server comfortably supports roughly 10–20× that many people online. Production (real PostgreSQL, a cloud server) is faster than this test machine. Add servers behind a load balancer (and set the Upstash variables) to grow beyond that.

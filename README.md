# SI — Super Intelligent

An AI assistant platform: chat in any language, with streaming answers, saved history and two thinking modes.
Built with Next.js 15, TypeScript, PostgreSQL (Drizzle ORM) and DeepSeek.

## Quick start (Windows)
1. Put your DeepSeek key in `.env` (see `.env.example`).
2. Double-click **start.bat**. It builds SI if needed, runs it in the background and opens your browser.
3. Double-click **stop.bat** to shut it down.

## Guides
- **[docs/LAUNCH.md](docs/LAUNCH.md): the go-live checklist. Start here.**
- [docs/DEPLOY.md](docs/DEPLOY.md): put SI online (GitHub, Neon, Railway, domain, email, monitoring, launch checklist)
- [docs/PAYMENTS.md](docs/PAYMENTS.md): turn on paid plans with Lemon Squeezy
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how everything works, and the roadmap

## Working on the code
```bash
npm run dev        # development server with instant reload: http://localhost:3002
npm run typecheck  # check for TypeScript errors
npm run build      # production build
```
After changing `src/lib/db/schema.ts`, run `npm run db:generate` to create a migration.
Migrations apply automatically when the server starts.

## Project map
| Path | What it is |
|---|---|
| `src/app/page.tsx`, `src/components/Chat.tsx` | The chat interface |
| `src/components/Markdown.tsx` | Safe Markdown and code rendering |
| `src/app/globals.css` | All styling (light and dark themes) |
| `src/lib/i18n.ts` | Interface translations (10 languages) |
| `src/app/api/chat/route.ts` | Chat endpoint: validation, rate limits, streaming, saving |
| `src/app/api/conversations/` | List, open, rename and delete chats |
| `src/app/api/health/route.ts` | Health check for monitoring |
| `src/lib/ai/deepseek.ts` | AI provider (swap or add models here) |
| `src/lib/db/` | Database schema and connection |
| `src/lib/session.ts` | Signed session cookies |
| `src/lib/rate-limit.ts` | Abuse protection |
| `src/lib/plans.ts` | **Plans, prices and daily limits — edit here** |
| `src/lib/pricing.ts` | What each AI model costs you per token |
| `src/lib/usage.ts` | Quota checks and cost recording |
| `src/app/admin/page.tsx` | Admin dashboard at `/admin` |
| `src/components/AuthModal.tsx`, `SettingsModal.tsx`, `PricingModal.tsx` | Sign-in, settings and pricing screens |
| `src/lib/i18n*.ts` | Translations (interface, accounts, plans) |
| `drizzle/` | Database migrations |
| `docs/ARCHITECTURE.md` | How the system works and the roadmap |
| `legacy/` | The first prototype (kept for reference) |

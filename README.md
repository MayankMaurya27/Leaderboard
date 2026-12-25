# MANTRASTRA Round 2 — Separate Judge Panel & Leaderboard (Vercel)

Standalone SvelteKit (`@sveltejs/adapter-vercel`) judge console and public leaderboard extracted from the main MANTRASTRA codebase.
Completely isolated from the live Cloudflare Workers deployment (`jp_*` database tables only).

## Routes
- `/` — Public **Leaderboard** (Rank, Team, Leader, Evaluations, Final Score; pure `"1224"` competition ranking `1, 1, 3`; server-side hidden enforcement; search filter; snapshot badge)
- `/login` — Judge / Admin sign-in (`JUDGE_PASSWORD` / `ADMIN_PASSWORD`)
- `/judge` — Protected **Judge Panel**:
  - Run **Gemini AI PR Evaluation** from any GitHub PR URL (saves as `provisional`)
  - Enter **Manual Scores** (Correctness /60, Edge Cases /25, Code Quality /15)
  - Add / update teams & leader names
  - Approve, adjust, or reject evaluations
- `/admin` — Protected **Admin Control**:
  - Preview approved standings, **Publish & Show** / **Republish Snapshot** / **Hide Leaderboard**
  - View immutable snapshot history with SHA-256 checksums
  - Bulk-import teams & challenges via JSON
- `GET /api/leaderboard` — Public JSON leaderboard (`403` when hidden) — returns `perRepo`, `totalPrs`, `rankingsByPrCount`, and `scoreSnapshot`
- `POST /api/judge/evaluate` — Protected programmatic AI evaluation endpoint
- `POST /api/webhooks/sync-repos` — Pulls all PRs across monitored GitHub repos (`GITHUB_MONITORED_REPOS`), auto-categorizes teams from PR/fork descriptions, and updates the PR-count leaderboard (`Authorization: Bearer $SYNC_WEBHOOK_SECRET` or session cookie)
- `POST /api/webhooks/github` — Native GitHub `pull_request` webhook (`X-Hub-Signature-256`) — saves PR + team category immediately and runs AI provisional scoring
- `POST /api/webhooks/pr-trigger` — Custom GitHub Actions trigger (`X-Signature-256` or `Authorization: Bearer`) matching `notify-pr-evaluation.yml`

## Setup & Deploy on Vercel
1. Create a fresh Vercel project and set **Root Directory** to `judge-leaderboard-vercel` (or push this folder as its own repo).
2. Add the environment variables from `.env.example` in **Vercel → Project → Settings → Environment Variables**.
3. Initialize the isolated `jp_*` tables once:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:init
   ```
4. Sync team names, leader names, and challenges read-only from MANTRASTRA (never copies passwords, emails, or phone numbers, and never writes to MANTRASTRA tables):
   ```bash
   MANTRASTRA_READONLY_DATABASE_URL="postgresql://..." DATABASE_URL="postgresql://..." npm run sync:mantrastra
   ```
5. Connect your webhook on the 6 challenge repos:
   - **Native GitHub Webhook:** `https://<your-vercel-domain>/api/webhooks/github` (`application/json`, `GITHUB_WEBHOOK_SECRET`, event: `Pull requests`)
   - **OR GitHub Actions (`notify-pr-evaluation.yml`):** set `EVALUATION_BACKEND_URL=https://<your-vercel-domain>/api/webhooks/pr-trigger` and `EVALUATION_WEBHOOK_SECRET` (or `EVALUATION_AUTH_TOKEN`).

## Local Development
```bash
npm install
cp .env.example .env
# Fill in .env
npm run db:init
npm run dev
```

## Security Notes
- Only `status = 'approved'` evaluations ever count toward published leaderboard snapshots.
- Hidden leaderboard enforcement runs server-side on both `/` and `/api/leaderboard`.
- Untrusted PR diffs are bounded and isolated inside `<UNTRUSTED_PR_DIFF>` delimiters with strict Zod output validation.
- Webhook endpoints enforce constant-time HMAC-SHA256 verification and deduplicate deliveries via `jp_webhook_events.delivery_id`.
- Sessions store SHA-256 hashes only in `jp_sessions` with `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies.


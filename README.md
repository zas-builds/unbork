# Unbork

Internal repository. Private.

Unbork checks a live website from outside and reports, in plain English, in
five areas: Works, Safe (including keys that can run up a bill), Legal,
Findable (Google, AI assistants, share previews) and Email (SPF, DMARC,
Supabase's test sender). The free check shows every problem and an AI-written
verdict; the paid full report (not live yet) adds fix steps, a paste-ready
prompt per problem and an AI-written launch pack, including recent public
threads where people ask for what the app does (Anthropic web search, limited
to Reddit, Hacker News and Indie Hackers; a thread is kept only if its address
came back from the search). Plans, in rupees for everyone: Free; Launch Rs 699
once per site; Unborked Rs 1,999 per 30 days, no auto-renewal (guides, self-checking
checklist, chat, weekly checks; being built, not on sale). /sample shows a
fixed example report drawn by the real renderer (public/assets/sample-report.json). Payments are final; a payment that fails to unlock is unlocked or
returned.

Cost limits: one payment writes the launch pack at most MAX_PACKS (3) times
(lib/unlocks.mjs); past AI_VERDICTS_PER_DAY (300) checks a day the report uses
the plain verdict (netlify/functions/scan.mjs); the AI account has its own
monthly spend limit.

AI (lib/ai.mjs) is off unless `UNBORK_AI=on` and `ANTHROPIC_API_KEY` are set.

## Layout

- `public/` static site: landing page and report (`index.html`, `assets/`),
  `privacy.html`, `terms.html`, SEO files. No build step, no third-party
  requests, strict CSP set in `netlify.toml`.
- `netlify/functions/scan.mjs` the one endpoint, `/api/scan`, rate limited to
  10 checks per minute per IP.
- `lib/` all logic, no platform code:
  - `safeFetch.mjs` fetching pasted addresses safely: redirects re-checked hop
    by hop, private and reserved IPs refused at connect time, web ports only.
  - `fetchSite.mjs` page, scripts, deep-link probe and legal page chunks, with
    time and size caps.
  - `checks/` page loads, keys, settings, deep links, legal basics, headers.
  - `rules.mjs` every legal source, official URLs only, with the date verified.
  - `fixes.mjs` the paid content. Never sent to the browser unless
    `includeFixes` is set (owner preview key in `UNBORK_PREVIEW_KEY`).
- `test/` `npm test`, no network needed.
- `tools/dev-server.mjs` local server; `tools/audit-rules.mjs` lists legal
  sources due for a re-check (`npm run audit-rules`).

## Rules for changing checks

1. A finding ships only if it can be proved from what the host sends.
2. Calibrate every new check against at least five real live sites before it
   ships. A finding that fires on healthy sites does not ship.
3. Legal findings are never red, never say "compliant", and always cite a
   source from `rules.mjs`. Re-verify sources at least every 90 days.

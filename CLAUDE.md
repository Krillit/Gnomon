# CLAUDE.md — Gnomon

## Who You're Working With
Gnomon is an open attention measurement standard. Write well-commented, readable code a contributor can understand, modify, and explain.

## Current Build: v0.3.1 (deployed Mar 23 2026)
- 52K+ impressions collected to Google Sheets · hit hard limit Mar 16 2026 · migrated to Supabase Mar 23 2026
- ~5% measurement rate (deployment issue — Ad Ops using Format C pixel instead of JS tag; no code fix needed)
- Worker ID: `64675a8a-c714-4245-b369-78c6c9b01ab9`
- Modelled scanner (Path C) added Apr 2026 — headless browser, Railway PostgreSQL, 100+ domain pipeline

## Which Phase Are You Working In?
**Identify this before starting any task:**
- **MVP maintenance** — bug fixes, v0.3.x changes, Ad Ops support → apply MVP Constraints section
- **Product evolution** — Tier 2/3 signals, data pipeline swap, Path B, API layer → MVP constraints are temporary; apply Full Product Requirements

---

## Architecture

### Now (v0.3.1 — MVP)

**Path A — Live JS Tag (active)**
```
Publisher Page → gnomon.js (~5KB, Path A ad server tag)
  ├── Intersection Observer → visibility %
  ├── Page Visibility API  → tab active state
  ├── focus/blur events    → window focus
  └── sendBeacon() on unload → POST /beacon
         ↓
Cloudflare Worker → Supabase REST API → raw_data table (28 cols, PostgreSQL)
```
Data: real user impressions. One row per beacon. Join key: campaign_id + publisher_domain.

**Path C — Modelled Scanner (active, Apr 2026)**
```
scanner/scanner.py (headless Playwright, runs on laptop or VPS)
  ├── Navigate to publisher URL
  ├── Scroll to trigger lazy-load ads
  ├── Inject slot scanner JS (4 detection strategies)
  └── Apply Gnomon Score formula using device priors
         ↓
Railway PostgreSQL
  ├── modeled_placements  — slot-level Gnomon Score (one row per slot per scan)
  ├── domains             — master publisher registry
  ├── scan_runs           — job tracking
  ├── scan_errors         — failed crawl log
  └── domain_scores_daily — daily aggregated roll-up
```
Data: modelled scores. No real user required. Use for pre-campaign scoring and pixel-only publishers.
Cross-system join to Supabase: campaign_id + publisher_domain.
Full docs: scanner/README.md

### Full Product Target (pending approval)
```
Every Exchange Creative (Path B — creative wrapping at exchange level, no Ad Ops action)
  └── gnomon.js (Tier 1 + 2 + 3 signals)
         ↓ POST /beacon
Cloudflare Worker (JWT auth)
         ↓
ClickHouse or CF Analytics Engine
         ↓
Reporting API → Campaign Dashboard → Client-facing Gnomon Score
         ↓ (Phase 3)
Blockchain anchoring — tamper-proof, auditable per-impression records
```

---

## Signal Roadmap

| Tier | Status | Signals |
|------|--------|---------|
| **Tier 1** Foundation | ✅ v0.3.0 | Viewport visibility %, tab active, window focus, time-in-view |
| **Tier 2** Engagement | 🔲 Not built | Mouse proximity/hover, scroll velocity, scroll depth, click/touch, device orientation (mobile) |
| **Tier 3** Quality | 🔲 Not built | Ad clutter density, user idle (IdleDetector API), video engagement events, session depth, time-of-day, ad-to-screen ratio |

Tier 2 and 3 require approval. Gnomon Score weights change when new signals are added — don't update scoring without confirmation.

---

## Key Files

| File | Purpose |
|------|---------| 
| `src/gnomon.js` | Snippet source — Tier 1, v0.3.0 |
| `dist/gnomon.min.js` | Minified (~8.7KB). Rebuild: `npx terser src/gnomon.js -o dist/gnomon.min.js -c -m` |
| `worker/index.js` | Cloudflare Worker — `/beacon`, `/pixel`, `/snippet` routes |
| `worker/wrangler.toml` | Worker config. Deploy: `cd worker && npx wrangler deploy` |
| `test/test-page.html` | Local test page with live debug panel |
| `AD_OPS_GUIDE.md` | Tag formats A/B/C for CM360, DV360, Beeswax — keep in sync with snippet changes |
| `scanner/scanner.py` | Modelled Gnomon Score batch scanner — headless Playwright, writes to Railway |
| `scanner/railway-schema.sql` | Railway PostgreSQL schema — apply once to provision DB |
| `scanner/README.md` | Full deep-dive: Path A vs Path C, cross-system join, domain coverage |

---

## Live Endpoints
- Snippet: `https://YOUR_SUBDOMAIN.workers.dev/snippet`
- Beacon:  `https://YOUR_SUBDOMAIN.workers.dev/beacon`
- Pixel:   `https://YOUR_SUBDOMAIN.workers.dev/pixel`

## Tag Formats (v0.3.0)
- **Format A (CM360/GAM):** `window.GNOMON_CONFIG` block + `<script src="...snippet" async>`.
- **Format B (DV360 compact):** `<script src="...snippet?cid=&pid=&rid=&sz=" async>` — all config in URL params, ~150 chars
- **Format C (pixel):** GET `/pixel?cid=&pid=&rid=&sz=`. Delivery tracking only. Zero attention data. Most campaigns are wrongly using this — fix is swapping to A or B.
- URL param map: `cid`=campaignId · `pid`=placementId · `rid`=creativeId · `sz`=adSize · `fmt`=adFormat · `sel`=selector · `dbg`=debug

---

## Gnomon Score — Tier 1 (current)
```
time_score       = min(100, (1 - exp(-time/5)) * 100)    — 40%
visibility_score = <50%→0, 50%→30, 75%→60, 100%→100     — 25%
active_score     = (tab_active AND window_focused)?100:0  — 20%
session_score    = 1 session→100, 2→70, 3+→40            — 10%
premium_bonus    = gnomon premium met ? 100 : 0           — 5%
Floors: !MRC viewable → Gnomon Score=0 | MRC but not Premium → cap Gnomon Score at 40
```
Bands: 80–100 premium · 60–79 high · 30–59 moderate · 10–29 low · 0–9 negligible

---

## Data Store

| Phase | Store | Capacity | Status |
|-------|-------|----------|--------|
| v0.3.0 | Google Sheets (RawData, A–AB) | ~357K rows — hit limit Mar 16 2026 | Archive (read-only) |
| **v0.3.1** | **Supabase PostgreSQL (raw_data table, 28 cols)** | **Unlimited** | **Active — live JS tag data** |
| **Apr 2026** | **Railway PostgreSQL (modeled_placements + 4 tables)** | **Unlimited** | **Active — modelled scanner data** |
| Near-term | Add `sampleRate` param to snippet (10% sample → ~10M delivery) | Small code change | Not built |
| Phase 2 | ClickHouse or CF Analytics Engine (swap Worker output only) | Unlimited | Needs approval |

Google Sheets archive: use your own spreadsheet. Do not commit its id.
Measurement rate (Sheets): `=SUM(RawData!Z:Z)/SUM(RawData!Y:Y)` · Key cols: V=beacon_type · Y=delivered · Z=measured · AA=ad_size · AB=time_to_first_view_sec

Supabase query for measurement rate. Count impressions, not beacon rows:
`SELECT COUNT(*) FILTER (WHERE measured_impression = 1)::float / NULLIF(COUNT(*) FILTER (WHERE delivered_impression = 1), 0) FROM impressions_v;`

Worker secrets (set via `wrangler secret put`, never commit to git):
`SUPABASE_URL` · `SUPABASE_ANON_KEY`

---

## Engineering Gates — Requires Approval Before Building
1. **Path B** — creative wrapping at exchange level (100% coverage, no Ad Ops tagging, one engineering sprint)
2. ~~**Data pipeline**~~ — ✅ Done (Mar 23 2026) — migrated to Supabase
3. **Custom domain** — a first-party hostname via a Cloudflare Worker route (needed for CSP compatibility with some publishers).
4. **Tier 2/3 signals** — mouse/scroll/idle/video; requires new Gnomon Score weighting model
5. **Blockchain anchoring** — Phase 3, on-chain impression records (Gnomon's unique differentiator vs Lumen/Adelaide)
6. **Reporting API + dashboard** — client-facing Gnomon Score access; requires auth design and API versioning

---

## Code Rules (Always Apply)
- Vanilla JS only — no TypeScript, no npm packages in the snippet, no frameworks
- `const`/`let` only, arrow functions, meaningful variable names (no `x`, `cb`, `fn`)
- Comment WHY not what — a contributor needs to understand every section
- `debug` flag gates all `console.log` calls
- try/catch around anything that could fail — never throw, never break the ad creative
- Zero cookies, localStorage, sessionStorage, or PII collected
- Snippet: self-contained, async, non-blocking; target <5KB minified
- Always rebuild `dist/` after editing `src/gnomon.js`
- Always update `AD_OPS_GUIDE.md` if tag formats or fields change

## MVP Constraints (v0.3.x maintenance only — do NOT apply to full product work)
- Don't add auth to `/beacon` (fire-and-forget by design at this scale)
- Google Sheets replaced by Supabase (Mar 23 2026)
- Don't create new files unless absolutely necessary — edit existing ones
- Don't design for hypothetical future requirements beyond what's explicitly asked

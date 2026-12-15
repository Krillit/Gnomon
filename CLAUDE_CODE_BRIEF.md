# CLAUDE CODE BRIEF — Gnomon MVP

## Who this is for

Gnomon contributors. Write clear, well-commented code that someone can understand, modify, and debug.

## What I Need You to Build

A three-component MVP system that measures ad attention on live publisher pages:

1. **A JavaScript snippet** (`src/gnomon.js`) that runs on a publisher's web page alongside an ad creative
2. **A Cloudflare Worker** (`worker/index.js`) that receives data and writes to Google Sheets
3. **A test page** (`test/test-page.html`) that lets a contributor verify everything works locally

## Component 1: Attention Snippet (`src/gnomon.js`)

### What it does
Measures four signals on an ad placement and sends the data to an endpoint when the user leaves the page.

### Signal 1: Viewport Visibility (Intersection Observer API)
- Observe the ad container element using Intersection Observer
- Track what % of the ad is visible in the viewport
- Use thresholds: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0]
- Record: current visibility %, peak visibility %, number of times the ad entered/exited the viewport (visibility_sessions)
- MDN reference: https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API

### Signal 2: Tab Active State (Page Visibility API)
- Detect when the browser tab is hidden (user switched tabs) or visible
- Record state changes with timestamps
- Track total time the tab was hidden
- MDN reference: https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API

### Signal 3: Window Focus (Focus/Blur Events)
- Detect when the browser window gains/loses focus
- Record state changes with timestamps
- Distinguish from tab visibility (both must be true for time-in-view to count)

### Signal 4: Time-in-View Calculation
- Accumulate time ONLY when ALL three conditions are simultaneously true:
  1. Ad is visible at or above the configured threshold (default: ≥75% for Gnomon Premium)
  2. Browser tab is active (not hidden)
  3. Browser window has focus
- If any condition becomes false, stop accumulating
- When conditions become true again, resume accumulating
- Track: total_time_in_view_sec, peak_continuous_view_sec (longest unbroken period)

### Scoring: Gnomon Score
Calculate a score from 0–100 using this formula:

```
time_score = min(100, (1 - exp(-total_time / 5)) * 100)  // diminishing returns curve, 0-15s mapped to 0-100
visibility_score = scaled: <50% = 0, 50% = 30, 75% = 60, 100% = 100
active_score = (tab_active AND window_focused) ? 100 : 0
session_score = (sessions == 1) ? 100 : (sessions == 2) ? 70 : 40
premium_bonus = viewable_gnomon_premium ? 100 : 0

Gnomon Score = (time_score × 0.40) + (visibility_score × 0.25) + (active_score × 0.20) + (session_score × 0.10) + (premium_bonus × 0.05)

// Floor rules:
if (!viewable_mrc) Gnomon Score = 0
if (viewable_mrc && !viewable_gnomon_premium) Gnomon Score = min(Gnomon Score, 40)
```

### Viewability Standards (evaluate against all three simultaneously)
- **MRC Baseline:** ≥50% visible for ≥1 continuous second (display) or ≥2s (video)
- **Gnomon Premium:** ≥75% visible for ≥2 continuous seconds (display) or ≥3s (video)
- **GroupM:** 100% visible (any duration)

### Attention Band
Based on Gnomon Score:
- 80–100: "premium"
- 60–79: "high"
- 30–59: "moderate"
- 10–29: "low"
- 0–9: "negligible"

### Data Delivery
- On page unload (`beforeunload` or `pagehide`), send the payload via `navigator.sendBeacon()`
- Also send a heartbeat beacon every 30 seconds as a fallback (in case unload doesn't fire)
- Payload format: JSON, gzip compressed if possible, otherwise plain JSON
- Fallback: if `sendBeacon` is not supported, use `fetch` with `keepalive: true`

### JSON Payload Schema
```json
{
  "impression_id": "alx_[random 12 char alphanumeric]",
  "campaign_id": "[from config]",
  "placement_id": "[from config]",
  "creative_id": "[from config]",
  "publisher_domain": "[window.location.hostname]",
  "device_type": "[desktop|mobile|tablet — detect from user agent]",
  "page_url": "[window.location.href — truncated to 200 chars]",
  "timestamp_served": "[ISO 8601 — when snippet initialised]",
  "timestamp_first_view": "[ISO 8601 — when ad first entered viewport, or null]",
  "timestamp_last_view": "[ISO 8601 — when ad last left viewport, or null]",
  "total_time_in_view_sec": 4.7,
  "peak_continuous_view_sec": 3.2,
  "max_visibility_pct": 100,
  "avg_visibility_pct": 82,
  "visibility_sessions": 1,
  "tab_active": true,
  "tab_hidden_duration_sec": 0.0,
  "window_focused": true,
  "viewable_mrc": true,
  "viewable_gnomon_premium": true,
  "viewable_groupm": false,
  "attention_score": 67,
  "attention_band": "high",
  "ad_load_type": "eager",
  "beacon_type": "final",
  "browser_support": true,
  "consent_status": "no_cmp",
  "snippet_version": "0.1.0"
}
```

### Configuration
The snippet reads configuration from `window.GNOMON_CONFIG`. Data attributes on the ad container are documented as an example only; the snippet does not read them.

```javascript
// Option A: Global config object (set before snippet loads)
window.GNOMON_CONFIG = {
  beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon',
  campaignId: 'camp_example',
  placementId: 'plc_example',
  creativeId: 'crv_example',
  adContainerSelector: '#ad-container',
  adFormat: 'display',
  debug: false,
};

// Option B: Data attributes on the ad container
// <div id="ad-container"
//   data-gnomon-campaign="camp_example"
//   data-gnomon-placement="plc_example"
//   data-gnomon-creative="crv_example">
```

### Critical Requirements
- MUST NOT throw errors or break the ad creative under any circumstances
- MUST NOT use cookies, localStorage, sessionStorage, or any on-device storage
- MUST NOT collect PII
- MUST be fully self-contained — zero external dependencies
- MUST be async and non-blocking — should not delay page load or ad rendering
- MUST gracefully degrade if any API is unsupported (set browser_support: false, still send what data is available)
- MUST handle the ad container not existing yet on page load (use MutationObserver to wait for it)
- Target: <5KB minified, <50ms added page load time
- Well-commented code — I need to understand every section

### TCF / Consent Handling
- Check if `__tcfapi` exists on the page (indicates a Consent Management Platform is present)
- If present, check Purpose 7 (Measure ad performance) consent status
- Set `consent_status` accordingly: "granted", "denied", "not_confirmed", "no_cmp"
- Always proceed with tracking regardless of consent status for MVP (we're not using cookies or PII)
- This is for audit trail purposes, not for gating functionality

---

## Component 2: Cloudflare Worker (`worker/index.js`)

### What it does
Receives beacon POST requests and appends the data as a new row in a Google Sheet.

### Requirements
- Accept POST requests at `/beacon` path
- Parse JSON body from the beacon payload
- Validate: reject if `impression_id` is missing or payload is malformed
- Authenticate with Google Sheets API using a service account
- Append one row to the configured Google Sheet (sheet name: "RawData")
- Return 204 No Content (sendBeacon can't read responses)
- Handle errors gracefully — log them, don't crash
- Handle CORS — beacons come from any publisher domain
- Rate limit: reject if more than 10 requests per second from the same IP (basic abuse protection)

### Google Sheets Row Format
Map the JSON payload fields to columns A through X in order:
```
A: timestamp_served
B: impression_id
C: campaign_id
D: placement_id
E: creative_id
F: publisher_domain
G: device_type
H: total_time_in_view_sec
I: peak_continuous_view_sec
J: max_visibility_pct
K: avg_visibility_pct
L: visibility_sessions
M: tab_active
N: window_focused
O: tab_hidden_duration_sec
P: viewable_mrc
Q: viewable_gnomon_premium
R: viewable_groupm
S: attention_score
T: attention_band
U: ad_load_type
V: beacon_type
W: browser_support
X: consent_status
```

### Environment Variables (Cloudflare Worker Secrets)
```
GOOGLE_SERVICE_ACCOUNT_EMAIL = the service account email
GOOGLE_PRIVATE_KEY = the service account private key (PEM format)
GOOGLE_SHEET_ID = the ID from the Google Sheet URL
```

### wrangler.toml
```toml
name = "gnomon"
main = "index.js"
compatibility_date = "2024-01-01"

[vars]
SHEET_NAME = "RawData"
```

---

## Component 3: Test Page (`test/test-page.html`)

### What it does
A standalone HTML page that simulates a publisher page with an ad placement. Used for local testing before deploying on a live campaign.

### Requirements
- Include enough content above the ad that the user must scroll to reach it
- Include a clearly marked ad container (728×250 leaderboard or 300×250 MPU)
- Load the attention snippet targeting the ad container
- Show a small live debug panel (bottom-right corner) displaying:
  - Current visibility %
  - Tab active state
  - Window focused state
  - Running time-in-view
  - Current Gnomon Score
  - Beacon status (pending / sent / failed)
- When a beacon fires, log the full payload to the browser console
- For local testing, the beacon endpoint can default to a mock (just console.log the payload) unless a real endpoint is configured
- Include instructions at the top of the page telling the tester what to do:
  "Scroll down to bring the ad into view. Try switching tabs, clicking outside the browser window, and scrolling past the ad. Navigate away to trigger the beacon."

---

## Code Style Preferences
- Well-commented — explain WHY, not just what
- Use `const` and `let`, never `var`
- Use arrow functions where appropriate
- Meaningful variable names (not `x`, `cb`, `fn`)
- Group related functionality into clearly named sections with comment headers
- Error handling: try/catch around anything that could fail
- Console.log in debug mode only (gated behind config.debug flag)

## What NOT to Do
- Don't use TypeScript (keep it simple vanilla JS for now)
- Don't use npm packages or build tools in the snippet (zero dependencies)
- Don't use React, Vue, or any framework
- Don't use cookies, localStorage, or sessionStorage
- Don't over-engineer — this is an MVP, not a production system
- Don't create a database — Google Sheets is the data store for now
- Don't add authentication to the beacon endpoint beyond basic validation (it's a fire-and-forget beacon)

## Getting Started

When I open Claude Code, I will:

1. Share this brief with you
2. Ask you to create the repo structure
3. Ask you to build Component 1 (the attention snippet) first
4. Then Component 2 (the Cloudflare Worker)
5. Then Component 3 (the test page)
6. Then we'll test end-to-end locally

Please ask me clarifying questions before starting if anything is ambiguous. I'd rather get the spec right than iterate on misunderstandings.

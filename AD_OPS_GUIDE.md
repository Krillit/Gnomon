# Gnomon — Ad Ops Implementation Guide

**Version:** 0.4.0 | **Last updated:** May 2026

---

## What This Is

A lightweight measurement tag (~5KB gzipped) that records how attentively users viewed an ad impression. It measures **Attentive Seconds** — the actual time a user was actively viewing the ad — and generates a **Gnomon Score** from 0–100 for every impression.

**Key metrics reported per impression:**
- **Attentive Seconds** — real time-in-view (seconds). The primary outcome metric. Comparable to Xpln.ai and Lumen Research standards.
- **APT (Attention Per Thousand)** — Attentive Seconds × 1,000. The campaign-level attention currency. Replaces CPM as the quality benchmark.
- **Gnomon Score (0–100)** — composite attention quality score
- **Viewability** — MRC, Gnomon Premium, and GroupM standards evaluated simultaneously

The process is identical to adding an IAS or DoubleVerify verification tag. No new script is needed per campaign — the tag template handles everything via standard ad server macros.

---

## Before You Start

You will need two things:

| # | What | Where to get it |
|---|------|----------------|
| 1 | **Ad server macro values** | See macro mapping table below — standard campaign/placement/creative IDs |
| 2 | **Confirmation that 3rd-party JS is permitted** | Check with publisher / ad server — same requirement as IAS or DoubleVerify tags |

> **No ad container selector needed.** As of v0.2.0, the snippet auto-detects the ad container using the script tag's parent element and Google Publisher Tag patterns. The same tag works across every publisher without any publisher-specific configuration.

---

## Campaign ID Naming Convention

The `cid` parameter (stored as `campaign_id` in the Google Sheet, column C) must follow a consistent format so data can be filtered and reported by campaign.

**Format:** `[advertiser-slug]_[campaign-slug]_[YYYYMM]`

**Examples:**
```
advertiser_a_spring_202604
advertiser_a_awareness_202603
advertiser_b_retargeting_202604
gnomon-internal_test_202603
```

**Rules:**
- All lowercase
- Hyphens within each segment (replace spaces with hyphens; remove all other special characters)
- Underscores between segments
- Date = YYYYMM of campaign flight start

> **Use the tag generator** — open `tools/tag-generator.html` in any browser. Enter the advertiser name, campaign name, and flight month and it generates the `cid` and the complete tag automatically.

> **If `camp_unknown` appears in the Sheet**, the `cid` parameter was not passed or the macro didn't expand. Regenerate the tag using the tag generator and confirm the correct macro syntax for your ad server.

---

## Step 1 — Choose Your Tag Format

Three tag formats are available depending on your platform. All route data to the same Gnomon reporting sheet.

---

### Format A — Standard Two-Tag (CM360, GAM, most DSPs)

The recommended default. A small config block sets the ids, then the snippet loads from your Worker.

```html
<!-- Gnomon v0.4.0 -->
<script>
window.GNOMON_CONFIG = {
  campaignId:  '%%CAMPAIGN_ID%%',
  placementId: '%%PLACEMENT_ID%%',
  creativeId:  '%%CREATIVE_ID%%',
  adSize:      '300x250'
};
</script>
<script src="https://YOUR_SUBDOMAIN.workers.dev/snippet" async></script>
```

Replace `300x250` with the actual creative size. The `adContainerSelector` field is **not required** — the snippet auto-detects the ad container.

> **`adFormat`** — omit for display (default). Set to `'video'` for video placements — this changes viewability thresholds (MRC: 1s display / 2s video).

---

### Format B — Compact Single-Tag (DV360, Studio, character-limited placements)

All config is encoded as URL parameters on the script `src`. No separate config block — the entire tag is one line, well under DV360's character limit.

```html
<script src="https://YOUR_SUBDOMAIN.workers.dev/snippet?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250" async></script>
```

**URL parameter reference:**

| Param | Config field | Example |
|-------|-------------|---------|
| `cid` | `campaignId` | `${CAMPAIGN_ID}` |
| `pid` | `placementId` | `${IO_ID}` |
| `rid` | `creativeId` | `${CREATIVE_ID}` |
| `sz`  | `adSize` | `300x250` |
| `fmt` | `adFormat` | `display` (default) or `video` |
| `sel` | `adContainerSelector` | `%23my-ad-div` (URL-encode `#` as `%23`) |
| `dbg` | `debug` | `1` to enable console logging |

---

### Format C — Pixel URL (Exchange, Beeswax, image-only placements)

For platforms that **cannot execute JavaScript** — Exchange notification URLs (nurl), Beeswax nurl/burl fields, and any placement that only accepts a 1×1 image pixel. Returns a transparent 1×1 GIF and logs a `delivered_impression` to the reporting sheet.

> **Note:** Pixel beacons record that an impression was delivered but cannot measure viewability or attention (no JavaScript = `measured_impression: 0`, `attention_score: 0`). Use this alongside a JS tag wherever possible.

**Pixel URL format:**
```
https://YOUR_SUBDOMAIN.workers.dev/pixel?cid=CAMPAIGN_ID&pid=PLACEMENT_ID&rid=CREATIVE_ID&sz=300x250
```

**Beeswax (nurl field in bid request config):**
```
https://YOUR_SUBDOMAIN.workers.dev/pixel?cid=${CAMPAIGN_ID}&pid=${LINE_ITEM_ID}&rid=${CREATIVE_ID}&sz=300x250&domain=${SITE_DOMAIN}
```

**Exchange (nurl / impression tracker):**
```
https://YOUR_SUBDOMAIN.workers.dev/pixel?cid=${CAMPAIGN_ID}&pid=${PLACEMENT_ID}&rid=${CREATIVE_ID}&sz=300x250
```

**DV360 impression pixel slot (impression tracking URL field):**
```
https://YOUR_SUBDOMAIN.workers.dev/pixel?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250
```

**Pixel URL parameters:**

| Param | Meaning | Required? |
|-------|---------|-----------|
| `cid` | Campaign ID | Yes |
| `pid` | Placement / Line Item ID | Yes |
| `rid` | Creative ID | Yes |
| `sz`  | Creative size (e.g. `300x250`) | Recommended |
| `domain` | Publisher domain | Optional (falls back to HTTP Referer) |
| `url` | Page URL (URL-encoded, max 200 chars) | Optional |

---

## Step 2 — Macro Mapping by Ad Server

| Field | CM360 | DV360 | GAM |
|-------|-------|-------|-----|
| Campaign ID | `%eaid!` | `${CAMPAIGN_ID}` | `%%PATTERN:c%%` |
| Placement ID | `%epid!` | `${IO_ID}` | `%%PATTERN:p%%` |
| Creative ID | `%ecid!` | `${CREATIVE_ID}` | `%%PATTERN:cr%%` |

### CM360 — Standard Tag

```html
<script>
window.GNOMON_CONFIG = {
  campaignId:  '%eaid!',
  placementId: '%epid!',
  creativeId:  '%ecid!',
  adSize:      '300x250'
};
</script>
<script src="https://YOUR_SUBDOMAIN.workers.dev/snippet" async></script>
```

### DV360 — Compact Single-Tag (recommended for DV360)

Paste this as a single line into the DV360 creative tag or Studio code field. No separate config block required.

```html
<script src="https://YOUR_SUBDOMAIN.workers.dev/snippet?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250" async></script>
```

### DV360 — Impression Pixel (for impression tracking URL slot)

Use this in DV360's impression tracking URL field when a script tag is not accepted:

```
https://YOUR_SUBDOMAIN.workers.dev/pixel?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250
```

---

## Step 3 — Where to Place the Tag

The tag can be placed in one of two ways depending on your setup:

| Method | How | When to use |
|--------|-----|-------------|
| **Container tag** | Paste into the ad slot's container tag in the ad server alongside the creative tag | Standard — works in most setups |
| **Inside the creative HTML** | Paste at the bottom of the creative's HTML source | When container tags aren't supported |

> The tag is non-blocking (`async`) and will never delay ad rendering or page load.

---

## Step 4 — Verify It's Working

**Option A — Browser console (quickest)**

1. Open the publisher's page in Chrome
2. Open DevTools → Console
3. Temporarily add `debug: true` to the config block
4. Reload — you should see messages like:
   ```
   [Gnomon] Gnomon Snippet v0.1.0 starting...
   [Gnomon] Ad container found: #div-gpt-ad-123...
   [Gnomon] IntersectionObserver attached to ad element
   ```

**Option B — Check Supabase**

Within a few seconds of the page loading, a new row should appear in the **raw_data** table in Supabase. Key columns to check:
- **campaign_id** — matches your campaign
- **attention_score** — a number between 0–100
- **attention_band** — one of: `premium`, `high`, `moderate`, `low`, `negligible`
- **attentive_seconds** — time-in-view in seconds (the primary metric)
- **total_time_in_view_sec** — same value, legacy field name

---

## Attention Score Reference

| Score | Band | Meaning |
|-------|------|---------|
| 80–100 | **Premium** | Sustained, high-visibility view — exceeds Gnomon Premium standard |
| 60–79 | **High** | Strong view — meets Gnomon Premium (75% visible / 2s display) |
| 30–59 | **Moderate** | Meets MRC baseline but not Gnomon Premium |
| 10–29 | **Low** | Briefly in view |
| 0–9 | **Negligible** | Not meaningfully viewed |

Viewability standards evaluated on every impression:

| Standard | Display | Video |
|----------|---------|-------|
| MRC Baseline | 50% visible / 1 second | 50% visible / 2 seconds |
| Gnomon Premium | 75% visible / 2 seconds | 75% visible / 3 seconds |
| GroupM | 100% in view | 100% in view |

---

## Troubleshooting

| Issue | Likely cause | Fix |
|-------|-------------|-----|
| No data appearing in Supabase | Beacon not firing — wrong container selector | Check selector in browser DevTools → Elements |
| All scores = 0 | Ad never meets MRC threshold | Publisher may have ad below fold or in tiny slot |
| `camp_unknown` in reporting | No `cid` passed — macro didn't expand | Use the tag generator (`tools/tag-generator.html`) to regenerate the tag; confirm macro syntax with your ad server |
| Console error: `Ad container not found` | Selector doesn't match page | Re-confirm div ID with publisher |
| Tag blocked by consent banner | CMP blocking 3rd-party JS | Request CMP to classify as "Measurement" purpose (Purpose 7) |

---

## Technical Specs

| Property | Value |
|----------|-------|
| Script size | ~5KB minified, ~2KB gzipped |
| Added page load time | < 50ms |
| Browser coverage | ~96% (Chrome 51+, Firefox 55+, Safari 12.1+, Edge 15+) |
| Cookies / localStorage used | None |
| PII collected | None |
| GDPR / TCF | Default `consentMode` is `tcf`. The tag does not measure until purposes 1 and 7 are true, or `gdprApplies` is false. See README "Consent and privacy". |
| Snippet endpoint | `https://YOUR_SUBDOMAIN.workers.dev/snippet` |
| Beacon endpoint | `https://YOUR_SUBDOMAIN.workers.dev/beacon` |
| Pixel endpoint | `https://YOUR_SUBDOMAIN.workers.dev/pixel` |

### New fields in v0.4.0

| Field | Values | Description |
|-------|--------|-------------|
| `attentive_seconds` | float | Running total of attentive seconds on this impression. A later beacon replaces it. Do not sum heartbeat rows. Comparable to Xpln.ai / Lumen "Attentive Seconds". |
| `attention_score` | 0–100 | Gnomon Score composite quality score |
| `attention_band` | `premium` / `high` / `moderate` / `low` / `negligible` | Score band for quick filtering |

### Fields added in v0.3.0 (still present)

| Field | Values | Description |
|-------|--------|-------------|
| `delivered_impression` | `1` | Always 1 on each beacon. A heartbeat repeats it. Count distinct `impression_id`, not rows. |
| `measured_impression` | `0` or `1` | 1 if browser APIs were available; 0 if not. The measurement rate uses one value per `impression_id`. |
| `ad_size` | e.g. `300x250` | Creative dimensions — set via `adSize` config or `sz=` URL param |
| `time_to_first_view_sec` | float or `null` | Seconds from script load to ad's first in-viewport event |
| `total_time_in_view_sec` | float | Same as `attentive_seconds` — legacy field name, retained for backwards compatibility |

### APT Reference

| Metric | Formula | Example |
|--------|---------|---------|
| Attentive Seconds (AS) | Measured directly per impression | 1.5s |
| APT | avg AS × 1,000 | 1,500 |
| Nelson-Field benchmark (display) | — | 1.5s / APT 1,500 |
| Nelson-Field benchmark (video) | — | 2.3s / APT 2,300 |

> A campaign delivering APT 1,800 on display is outperforming the Nelson-Field benchmark by 20%.

---

## Contact

Questions or issues with this tag — contact the Gnomon team before going live.

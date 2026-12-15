# Campaign Tagging — Tag Generator & Naming Convention

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a self-contained HTML tag generator tool so Ad Ops can produce correctly-formatted Gnomon Score tags with consistent, human-readable campaign IDs — eliminating `camp_unknown` rows and inconsistent names in the Google Sheet.

**Architecture:** A single static HTML file (`tools/tag-generator.html`) with vanilla JS. No server required — it runs by opening the file in a browser. It takes human-readable inputs (advertiser, campaign, platform, sizes), enforces a `cid` naming convention, and outputs the complete ready-to-paste tag (Format A, B, or pixel URL). `AD_OPS_GUIDE.md` is updated to document the naming convention and link to the tool.

**Tech Stack:** Vanilla HTML/CSS/JS only. No frameworks, no npm, no external dependencies. Matches the CLAUDE.md code rules.

---

## Out of scope (requires approval or Ad Ops action only)
- **Publisher attribution** — adding `&domain=%%SITE%%` to pixel URLs: Ad Ops task, no engineering needed
- **Database migration** — Sheets → BigQuery/PostgreSQL: engineering gate
- **`campaign_name` as a new data field** — adding a new column to the Sheet: phase 2
- **Tier 2/3 signals, Path B, reporting API** — all Engineering Gates in CLAUDE.md

---

## Campaign ID Naming Convention

The `cid` field (column C in Google Sheet) must be:
- **Machine-readable and URL-safe**: lowercase, hyphens within segments, underscores between segments
- **Human-readable in reports**: advertiser and campaign name visible at a glance
- **Unique per campaign flight**: includes year-month to prevent collision across flights

**Format:** `[advertiser-slug]_[campaign-slug]_[YYYYMM]`

**Examples:**
```
advertiser_a_spring_202604
advertiser_a_awareness_202603
advertiser_b_retargeting_202604
gnomon-internal_test_202603
```

**Rules:**
1. All lowercase
2. Replace spaces with hyphens within each segment
3. Remove all characters that aren't a-z, 0-9, or hyphens
4. Segments separated by underscores
5. Date = YYYYMM of campaign flight start

The tag generator enforces this convention automatically from user input.

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `tools/tag-generator.html` | **Create** | Single-file tool: form → cid preview → tag output → copy to clipboard |
| `AD_OPS_GUIDE.md` | **Modify** | Add "Campaign ID Naming Convention" section + link to tag generator tool |

No changes to `src/gnomon.js`, `worker/index.js`, `dist/`, or `wrangler.toml`.

---

## Chunk 1: Tag Generator Tool

### Task 1: Build `tools/tag-generator.html`

**Files:**
- Create: `tools/tag-generator.html`

The tool is a single HTML file. Here is the complete implementation to write:

**HTML structure:**
- `<head>` — title, inline `<style>` (clean, minimal CSS — no external stylesheets)
- `<body>` — two columns: form on the left, output preview on the right
- `<script>` at the bottom — all logic inline

**Form fields (left column):**

| Field | Type | Details |
|-------|------|---------|
| Advertiser Name | text input | e.g. "Advertiser A" |
| Campaign Name | text input | e.g. "Spring Sale", "Awareness campaign" |
| Flight Month | month input (`<input type="month">`) | Defaults to current month |
| Platform | select | Options: CM360, DV360, DV360 Impression Pixel, Exchange / Beeswax |
| Ad Size | select | Common sizes: 300x250, 728x90, 160x600, 970x250, 320x50, 300x600, plus "Other (enter below)" |
| Custom Ad Size | text input | Only shown when "Other" is selected in Ad Size |
| Placement ID | text input | With placeholder hint for the correct macro per platform |
| Creative ID | text input | With placeholder hint for the correct macro per platform |
| Ad Format | radio | display (default) / video |
| Debug Mode | checkbox | Adds `dbg=1` to the tag |

**Output panel (right column):**

1. **Generated Campaign ID** — live-updating preview of the normalized `cid` value as the user types
2. **Complete Tag** — the full ready-to-paste tag based on platform selection
3. **Copy to clipboard** button per output field
4. **Warning banner** — shown if Placement ID or Creative ID is empty (yellow, non-blocking)

**JavaScript functions to implement:**

```js
// Normalize a free-text string to a URL-safe slug
// "Advertiser A Spring" → "advertiser-a-spring"
function toSlug(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')   // remove non-alphanumeric (keep spaces and hyphens)
    .replace(/\s+/g, '-')            // spaces → hyphens
    .replace(/-+/g, '-')             // collapse multiple hyphens
    .replace(/^-|-$/g, '');          // trim leading/trailing hyphens
}

// Build the cid from advertiser, campaign, and month inputs
// Returns e.g. "advertiser_a_spring_202604"
function buildCampaignId(advertiser, campaign, month) {
  const advertiserSlug = toSlug(advertiser) || 'unknown';
  const campaignSlug = toSlug(campaign) || 'unknown';
  const monthStr = month ? month.replace('-', '') : 'unknown'; // "2026-04" → "202604"
  return `${advertiserSlug}_${campaignSlug}_${monthStr}`;
}

// Build the macro hint text for Placement ID based on the selected platform
function getPlacementMacroHint(platform) {
  const hints = {
    'cm360':       '%epid!',       // CM360 actual macro for placement ID
    'dv360':       '${IO_ID}',
    'dv360-pixel': '${IO_ID}',
    'beeswax':     '${LINE_ITEM_ID}',
  };
  return hints[platform] || '';
}

// Build the macro hint text for Creative ID based on the selected platform
function getCreativeMacroHint(platform) {
  const hints = {
    'cm360':       '%ecid!',       // CM360 actual macro for creative ID
    'dv360':       '${CREATIVE_ID}',
    'dv360-pixel': '${CREATIVE_ID}',
    'beeswax':     '${CREATIVE_ID}',
  };
  return hints[platform] || '';
}

// Generate the complete tag string based on all inputs
function generateTag(cid, platform, size, placementId, creativeId, adFormat, debug) {
  const SNIPPET_URL = 'https://YOUR_SUBDOMAIN.workers.dev/snippet';
  const PIXEL_URL   = 'https://YOUR_SUBDOMAIN.workers.dev/pixel';

  const pid = placementId || getPlacementMacroHint(platform);
  const rid = creativeId  || getCreativeMacroHint(platform);
  const debugParam = debug ? '&dbg=1' : '';
  const fmtParam = adFormat === 'video' ? `\n  adFormat: 'video',` : '';
  const fmtUrlParam = adFormat === 'video' ? '&fmt=video' : '';

  if (platform === 'cm360') {
    // Format A — two-tag with GNOMON_CONFIG, plus the legacy config alias
    return `<!-- Gnomon v0.3.0 -->
<script>
window.GNOMON_CONFIG = {
  campaignId:  '${cid}',
  placementId: '${pid}',
  creativeId:  '${rid}',
  adSize:      '${size}',${fmtParam}
};
</script>
<script src="${SNIPPET_URL}" async></script>`.trim();
  }

  if (platform === 'dv360') {
    // Format B — compact single-tag with URL params
    return `<script src="${SNIPPET_URL}?cid=${cid}&pid=${pid}&rid=${rid}&sz=${size}${fmtUrlParam}${debugParam}" async></script>`;
  }

  if (platform === 'dv360-pixel') {
    // Pixel URL for DV360 impression tracking URL field
    return `${PIXEL_URL}?cid=${cid}&pid=${pid}&rid=${rid}&sz=${size}`;
  }

  if (platform === 'beeswax') {
    // Pixel URL for Beeswax nurl field — includes domain macro
    return `${PIXEL_URL}?cid=${cid}&pid=${pid}&rid=${rid}&sz=${size}&domain=\${SITE_DOMAIN}`;
  }

  return '';
}

// Copy text to clipboard and briefly change button label to "Copied!"
function copyToClipboard(text, buttonEl) {
  navigator.clipboard.writeText(text).then(() => {
    const original = buttonEl.textContent;
    buttonEl.textContent = 'Copied!';
    setTimeout(() => { buttonEl.textContent = original; }, 1500);
  });
}
```

**Event handling:** Attach a single `updateOutput()` function to the `input` and `change` events of every form field. It reads all values, calls `buildCampaignId()` and `generateTag()`, updates the output panel live, and shows/hides the warning banner.

**Default month value:** On page load, set the month input to the current year-month using:
```js
const now = new Date();
monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
```

**Placeholder hints:** Update the `placeholder` attribute of the Placement ID and Creative ID inputs dynamically when the platform changes, to show the correct macro for that platform.

**Show/hide custom size field:** Toggle visibility of the custom ad size input based on whether "Other" is selected in the size dropdown.

- [ ] **Step 1: Create `tools/` directory and write `tools/tag-generator.html`**

  Write the complete file following the structure and code above. The file should be fully functional when opened locally in a browser.

  Key things to get right:
  - All CSS inline in `<style>` — no external stylesheets
  - All JS inline in `<script>` — no external scripts
  - Live preview updates on every keystroke (no submit button needed)
  - Default platform = CM360, default size = 300x250, default format = display
  - Month input defaults to current YYYY-MM on load
  - Placeholder macros update when platform changes
  - Warning shown when pid or rid fields are empty
  - Output textarea is read-only so it can't be accidentally edited
  - Copy button below each output field

- [ ] **Step 2: Manual verification — open in browser**

  Open `tools/tag-generator.html` in Chrome. Verify:

  1. **Page loads** without console errors
  2. **Campaign ID live preview** updates as you type in Advertiser Name, Campaign Name
  3. **Slug normalization** works:
     - "Advertiser A" → `advertiser-a`
     - "Spring Sale 2026!" → `spring-sale-2026`
     - Combined: `advertiser-a_spring-sale-2026_202603`
  4. **Platform switching** updates the tag format correctly:
     - CM360 → two-tag format with config block
     - DV360 → single-tag with URL params
     - DV360 Impression Pixel → bare pixel URL
     - Beeswax → pixel URL with `&domain=${SITE_DOMAIN}`
  5. **Placeholder macros** update when you change platform (Placement ID / Creative ID hints)
  6. **Copy button** copies the output to clipboard
  7. **Warning banner** appears when Placement ID is empty, disappears when filled
  8. **Debug mode** checkbox adds `dbg=1` to the URL params (DV360 format)
  9. **Video format** radio adds `fmt=video` to URL params / `adFormat: 'video'` to config block

- [ ] **Step 3: Commit**

  ```bash
  git add tools/tag-generator.html
  git commit -m "feat: add tag generator tool for consistent campaign ID naming"
  ```

---

## Chunk 2: Update AD_OPS_GUIDE.md

### Task 2: Add campaign naming convention and tool reference to AD_OPS_GUIDE.md

**Files:**
- Modify: `AD_OPS_GUIDE.md`

**Changes to make:**

1. Add a new section **"Campaign ID Naming Convention"** between "Before You Start" and "Step 1 — Choose Your Tag Format". The section should:
   - Explain the format: `[advertiser-slug]_[campaign-slug]_[YYYYMM]`
   - Show 3-4 examples
   - Point to the tag generator: *"Use the tag generator (`tools/tag-generator.html`) to produce correctly-formatted tags automatically."*
   - Note what `camp_unknown` means in the Sheet and how to avoid it

2. Update the **Troubleshooting** table to add a row:

   | Issue | Likely cause | Fix |
   |-------|-------------|-----|
   | `camp_unknown` appearing in Sheet | No `cid` passed — macro didn't expand | Use the tag generator to build the tag; confirm macro syntax matches your ad server |

   (This row may already exist — update it rather than duplicating.)

- [ ] **Step 1: Read AD_OPS_GUIDE.md** (already done — reference the file read earlier in this session)

- [ ] **Step 2: Add "Campaign ID Naming Convention" section**

  Insert immediately after the "Before You Start" section (after the 3rd-party JS permission table, before "Step 1 — Choose Your Tag Format"). The section text:

  ```markdown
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
  - Hyphens within each segment (replace spaces and special characters)
  - Underscores between segments
  - Date = YYYYMM of campaign flight start

  > **Use the tag generator** — open `tools/tag-generator.html` in any browser. Enter the advertiser name, campaign name, and flight month and it generates the `cid` and the complete tag automatically.

  > **If `camp_unknown` appears in the Sheet**, the `cid` parameter was not passed or the macro didn't expand. Regenerate the tag using the tag generator and confirm the correct macro syntax for your ad server.

  ---
  ```

- [ ] **Step 3: Update the Troubleshooting table**

  The existing row `| \`camp_unknown\` appearing in Sheet | Macro not substituted | Confirm macro syntax with your ad server |` should be updated to:

  ```
  | `camp_unknown` in Sheet | No `cid` passed — macro didn't expand | Use the tag generator (`tools/tag-generator.html`) to regenerate the tag; confirm macro syntax with your ad server |
  ```

- [ ] **Step 4: Manual verification**

  - Open `AD_OPS_GUIDE.md` and confirm the new section renders correctly in a Markdown viewer (e.g. GitHub preview or VS Code preview)
  - Check the troubleshooting table row looks right

- [ ] **Step 5: Commit**

  ```bash
  git add AD_OPS_GUIDE.md
  git commit -m "docs: add campaign ID naming convention and tag generator reference"
  ```

---

## Final Verification Checklist

Before calling this complete:

- [ ] `tools/tag-generator.html` opens in Chrome without errors
- [ ] All four platform formats generate correct output (spot-check against AD_OPS_GUIDE.md tags)
- [ ] `cid` generated from "Advertiser A" + "Spring Sale" + "2026-04" = `advertiser_a_spring_202604`
- [ ] Copy buttons work
- [ ] AD_OPS_GUIDE.md naming convention section is present and readable
- [ ] Troubleshooting table updated
- [ ] No changes made to `src/`, `dist/`, `worker/`, or `test/`

# Testing the Gnomon Snippet

## Quick Start

### Option 1: Open in Browser (Simplest)

```bash
# From the repository root:
open test/test-page.html
```

Or just double-click `test/test-page.html` in Finder.

---

## What to Expect

### 1. **Open the Test Page**
You'll see:
- Instructions at the top
- A colorful simulated ad (below the fold - you need to scroll to it)
- A live debug panel in the bottom-right corner
- Content above and below the ad for scrolling

### 2. **Open the Browser Console**
**This is important!** The console shows detailed logs.

- **Chrome/Edge:** Press `Cmd + Option + J` (Mac) or `Ctrl + Shift + J` (Windows)
- **Firefox:** Press `Cmd + Option + K` (Mac) or `Ctrl + Shift + K` (Windows)
- **Safari:** Press `Cmd + Option + C` (Mac) - you may need to enable Developer menu first

### 3. **What You'll See in the Console**

When you first load the page:
```
[Gnomon] Gnomon Snippet v0.1.0 starting...
[Gnomon] Config: {beaconEndpoint: 'MOCK', campaignId: 'camp_test_local', ...}
[Gnomon] No CMP detected
[Gnomon] IntersectionObserver attached to ad element
[Gnomon] Page Visibility listener attached
[Gnomon] Window focus/blur listeners attached
[Gnomon] Unload handlers attached
[Gnomon] Heartbeat beacon started (interval: 30s)
[Gnomon] Attention tracking initialized successfully
```

### 4. **Scroll Down to the Ad**

When the ad enters the viewport:
```
[Gnomon] Ad entered view (100% visible) - session #1
[Gnomon] Measurement ticker stopped (ad not visible)
[Gnomon] Time-in-view: 0.3s (continuous: 0.3s)
[Gnomon] Time-in-view: 0.5s (continuous: 0.5s)
[Gnomon] Time-in-view: 0.8s (continuous: 0.8s)
... continues every 250ms while ad is visible
```

### 5. **Try Different Actions**

#### **Switch Tabs:**
1. Click on another browser tab
2. Come back to the test page
3. Console will show:
```
[Gnomon] Tab hidden
[Gnomon] Tab visible again (was hidden for 3.2s)
```

#### **Click Outside Browser:**
1. Click on another app (Finder, Slack, etc.)
2. Click back into the browser
3. Console will show:
```
[Gnomon] Window blurred
[Gnomon] Window focused
```

#### **Scroll Ad Out of View:**
1. Scroll down past the ad
2. Console will show:
```
[Gnomon] Ad exited view (0% visible)
[Gnomon] Measurement ticker stopped (ad not visible)
```

#### **Scroll Back Up:**
1. Scroll back up so the ad is visible again
2. Console will show:
```
[Gnomon] Ad entered view (100% visible) - session #2
```
Notice the session counter incremented!

---

## The Final Beacon

### How to Trigger It

Navigate away from the page (any of these will work):
- Click the browser's back button
- Close the tab
- Type a new URL in the address bar
- Click a link on the page (if there was one)
- Refresh the page

### What You'll See

```
🚀 BEACON SENT (MOCKED):
URL: MOCK

📦 PAYLOAD:
┌─────────────────────────────┬──────────────────────────────┐
│          (index)            │           Values             │
├─────────────────────────────┼──────────────────────────────┤
│ impression_id               │ 'alx_7f8a3b2c'              │
│ campaign_id                 │ 'camp_test_local'            │
│ placement_id                │ 'plc_test_page'              │
│ creative_id                 │ 'crv_test_ad'                │
│ publisher_domain            │ 'localhost'                  │
│ device_type                 │ 'desktop'                    │
│ page_url                    │ 'file:///Users/...'          │
│ timestamp_served            │ '2026-02-17T14:32:15Z'      │
│ timestamp_first_view        │ '2026-02-17T14:32:18Z'      │
│ timestamp_last_view         │ '2026-02-17T14:32:25Z'      │
│ total_time_in_view_sec      │ 4.7                          │
│ peak_continuous_view_sec    │ 3.2                          │
│ max_visibility_pct          │ 100                          │
│ avg_visibility_pct          │ 82                           │
│ visibility_sessions         │ 1                            │
│ tab_active                  │ true                         │
│ tab_hidden_duration_sec     │ 0.0                          │
│ window_focused              │ true                         │
│ viewable_mrc                │ true                         │
│ viewable_gnomon_premium     │ true                         │
│ viewable_groupm             │ false                        │
│ attention_score             │ 67                           │
│ attention_band              │ 'high'                       │
│ ad_load_type                │ 'eager'                      │
│ beacon_type                 │ 'final'                      │
│ browser_support             │ true                         │
│ consent_status              │ 'no_cmp'                     │
│ snippet_version             │ '0.1.0'                      │
└─────────────────────────────┴──────────────────────────────┘

Full JSON: { ... }
```

---

## Understanding the Results

### Viewability Standards

The beacon evaluates against three standards simultaneously:

| Standard | Threshold | Your Result |
|----------|-----------|-------------|
| **MRC Baseline** | ≥50% visible for ≥1s | ✅ `viewable_mrc: true` |
| **Gnomon Premium** | ≥75% visible for ≥2s | ✅ `viewable_gnomon_premium: true` |
| **GroupM** | 100% visible | ❌ `viewable_groupm: false` |

### Attention Score (Gnomon Score)

Your impression gets a score from 0-100:

```
Gnomon Score = 67 → "high" attention band
```

**How it's calculated:**
- **40%** from time-in-view (4.7s → good score)
- **25%** from visibility (82% avg → good)
- **20%** from tab/window state (both true → max score)
- **10%** from sessions (1 session → max score)
- **5%** from premium bonus (met threshold → max score)

### Attention Bands

| Score | Band | Meaning |
|-------|------|---------|
| 80-100 | **Premium** | Exceeds Gnomon Premium with sustained engagement |
| 60-79 | **High** | Meets Gnomon Premium with good time-in-view |
| 30-59 | **Moderate** | Meets MRC baseline but not Premium |
| 10-29 | **Low** | Briefly visible, low attention |
| 0-9 | **Negligible** | Not meaningfully viewed |

---

## Testing Scenarios

### Scenario 1: Perfect Attention
**Goal:** Get Gnomon Score 80+
1. Scroll to ad so it's 100% visible
2. Keep the tab active (don't switch tabs)
3. Keep the browser focused (don't click away)
4. Wait 5+ seconds
5. Navigate away

**Expected:** Gnomon Score ~85-95, band: "premium"

### Scenario 2: Moderate Attention
**Goal:** Get Gnomon Score 30-59
1. Scroll to ad so it's partially visible (50-75%)
2. Wait only 1-2 seconds
3. Navigate away

**Expected:** Gnomon Score ~35-45, band: "moderate"

### Scenario 3: Low Attention
**Goal:** Get Gnomon Score <30
1. Quickly scroll past the ad (don't let it stay visible)
2. Navigate away immediately

**Expected:** Gnomon Score ~5-15, band: "low" or "negligible"

### Scenario 4: Tab Switching
**Goal:** Test tab state tracking
1. Scroll to ad (100% visible)
2. Wait 3 seconds
3. Switch to another tab for 5 seconds
4. Switch back
5. Wait another 3 seconds
6. Navigate away

**Expected:**
- `total_time_in_view_sec` should be ~6s (only counted while tab active)
- `tab_hidden_duration_sec` should be ~5s

### Scenario 5: Multiple Sessions
**Goal:** Test session counter
1. Scroll down past the ad
2. Scroll back up to the ad
3. Scroll down again
4. Scroll back up again
5. Navigate away

**Expected:**
- `visibility_sessions` = 3 or 4
- Lower session score (hurts Gnomon Score slightly)

---

## Troubleshooting

### "Console shows no logs"
- Make sure `debug: true` is set in the config (it is by default in test page)
- Try refreshing the page

### "Ad is not being tracked"
- Check that the ad container has `id="ad-container"`
- Check that the snippet loaded (look for "[Gnomon]" in console)
- Try scrolling to bring the ad fully into view

### "Beacon doesn't fire"
- The final beacon only fires on page unload
- Try: closing the tab, clicking back button, or typing a new URL
- Check if the heartbeat beacon fired (every 30s) - that's logged too

### "Browser API not supported"
- Check `browser_support` in the payload
- Try a modern browser (Chrome 90+, Firefox 90+, Safari 14+)

---

## Next Steps

Once you're satisfied with local testing:

1. **Build the Cloudflare Worker** (Component 2)
   - Receives the beacon POST request
   - Writes data to Google Sheets

2. **Deploy the Worker**
   - Get a real endpoint URL
   - Update `beaconEndpoint` in config

3. **Test with Real Endpoint**
   - Change `beaconEndpoint` from `'MOCK'` to your Worker URL
   - Refresh test page
   - Trigger beacon
   - Check Google Sheet for new row

4. **Deploy on Live Campaign**
   - Add snippet to ad tag
   - Monitor real impressions flowing in

---

## Debug Panel (Bottom-Right)

The debug panel shows **approximate** live values:
- Visibility percentage
- Tab/window state
- Time-in-view counter
- Gnomon Score calculation

**Note:** The panel is for visual reference. The **console logs are the source of truth**.

---

## Questions?

If something isn't working as expected, check:
1. Browser console for errors
2. "[Gnomon]" logs for state changes
3. The final beacon payload (printed on unload)

The snippet is designed to never break the page - if something fails, it logs and continues gracefully.

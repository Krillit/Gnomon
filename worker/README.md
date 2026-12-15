# Cloudflare Worker Setup Guide

This Worker receives beacon POST requests from the attention snippet and writes the data to a Google Sheet.

---

## Prerequisites

- A Cloudflare account (free tier works)
- A Google account (for Google Cloud and Sheets)
- Node.js installed (for wrangler CLI)

---

## Step-by-Step Setup

### Step 1: Install Wrangler CLI

Wrangler is Cloudflare's CLI tool for deploying Workers.

```bash
npm install -g wrangler

# Verify installation
wrangler --version
```

---

### Step 2: Log in to Cloudflare

```bash
wrangler login
```

This opens your browser to authenticate with Cloudflare.

---

### Step 3: Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click **Select a project** → **New Project**
3. Name it: `Gnomon`
4. Click **Create**

---

### Step 4: Enable Google Sheets API

1. In the Google Cloud Console, search for **"Google Sheets API"**
2. Click **Google Sheets API** → **Enable**
3. Wait for it to enable (~30 seconds)

---

### Step 5: Create a Service Account

A service account is like a "robot user" that the Worker uses to access Google Sheets.

1. In Google Cloud Console, go to **IAM & Admin** → **Service Accounts**
2. Click **Create Service Account**
3. Set details:
   - **Name:** `Gnomon Worker`
   - **Description:** `Service account for writing attention data to Sheets`
4. Click **Create and Continue**
5. **Grant access:** Skip this (click Continue)
6. Click **Done**

---

### Step 6: Create Service Account Key

1. Click on the service account you just created
2. Go to the **Keys** tab
3. Click **Add Key** → **Create new key**
4. Choose **JSON** format
5. Click **Create**
6. A JSON file downloads automatically → **Save it securely!**

The JSON file looks like:
```json
{
  "type": "service_account",
  "project_id": "gnomon-attention-123456",
  "private_key_id": "abc123...",
  "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvQ...\n-----END PRIVATE KEY-----\n",
  "client_email": "gnomon-attention-worker@gnomon-attention-123456.iam.gserviceaccount.com",
  "client_id": "123456789",
  "auth_uri": "https://accounts.google.com/o/oauth2/auth",
  "token_uri": "https://oauth2.googleapis.com/token",
  ...
}
```

**You'll need:**
- `client_email` → This is the GOOGLE_SERVICE_ACCOUNT_EMAIL
- `private_key` → This is the GOOGLE_PRIVATE_KEY

---

### Step 7: Create the Google Sheet

1. Go to [Google Sheets](https://sheets.google.com/)
2. Create a new blank spreadsheet
3. Name it: `Gnomon Data - MVP`
4. Rename the first tab from "Sheet1" to **"RawData"** (must match exactly)

---

### Step 8: Add Header Row to the Sheet

In the "RawData" tab, add these headers in row 1:

| A | B | C | D | E | F | G | H | I | J | K | L | M | N | O | P | Q | R | S | T | U | V | W | X |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| timestamp_served | impression_id | campaign_id | placement_id | creative_id | publisher_domain | device_type | total_time_in_view_sec | peak_continuous_view_sec | max_visibility_pct | avg_visibility_pct | visibility_sessions | tab_active | window_focused | tab_hidden_duration_sec | viewable_mrc | viewable_gnomon_premium | viewable_groupm | attention_score | attention_band | ad_load_type | beacon_type | browser_support | consent_status |

**Quick way:** Copy-paste this into cell A1:
```
timestamp_served	impression_id	campaign_id	placement_id	creative_id	publisher_domain	device_type	total_time_in_view_sec	peak_continuous_view_sec	max_visibility_pct	avg_visibility_pct	visibility_sessions	tab_active	window_focused	tab_hidden_duration_sec	viewable_mrc	viewable_gnomon_premium	viewable_groupm	attention_score	attention_band	ad_load_type	beacon_type	browser_support	consent_status
```

---

### Step 9: Share the Sheet with the Service Account

**CRITICAL STEP:** The service account needs permission to write to your Sheet.

1. In the Google Sheet, click **Share** (top-right)
2. In the "Add people and groups" field, paste the **service account email** from Step 6
   - Example: `gnomon-attention-worker@gnomon-attention-123456.iam.gserviceaccount.com`
3. Set permission to **Editor**
4. **Uncheck** "Notify people" (it's a robot, doesn't need email)
5. Click **Share**

---

### Step 10: Get the Google Sheet ID

From the Google Sheet URL, copy the Sheet ID:

```
https://docs.google.com/spreadsheets/d/1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t/edit
                                          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
                                          This is your GOOGLE_SHEET_ID
```

---

### Step 11: Set Cloudflare Secrets

Now we configure the Worker with the credentials. These are stored encrypted in Cloudflare (never committed to git).

```bash
cd worker

# Set the service account email
npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_EMAIL
# When prompted, paste: gnomon-attention-worker@gnomon-attention-123456.iam.gserviceaccount.com

# Set the private key
npx wrangler secret put GOOGLE_PRIVATE_KEY
# When prompted, paste the ENTIRE private_key value from the JSON file
# Including the -----BEGIN PRIVATE KEY----- and -----END PRIVATE KEY----- lines
# Example:
# -----BEGIN PRIVATE KEY-----
# MIIEvQIBADANBgkqhkiG9w0BAQEFGnomon ScoreC...
# -----END PRIVATE KEY-----

# Set the Google Sheet ID
npx wrangler secret put GOOGLE_SHEET_ID
# When prompted, paste: 1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t
```

**Troubleshooting:** If the private key doesn't work, try:
1. Copy the entire `private_key` value from the JSON
2. Paste it into a text editor
3. Make sure it's all on one line OR has literal `\n` characters (not actual newlines)
4. Some terminals have issues with multiline input - if so, put it on one line

---

### Step 12: Deploy the Worker

```bash
cd worker

npx wrangler deploy
```

You'll see output like:
```
 ⛅️ wrangler 3.x.x
-------------------
Total Upload: 5.21 KiB / gzip: 1.82 KiB
Uploaded gnomon-attention-worker (1.23 sec)
Published gnomon-attention-worker (0.45 sec)
  https://gnomon-attention-worker.YOUR-SUBDOMAIN.workers.dev
Current Deployment ID: abc123-def456-ghi789
```

**Copy the Worker URL!** You'll need it in Step 13.

Example: `https://gnomon-attention-worker.myname.workers.dev`

---

### Step 13: Test the Worker

Let's send a test beacon to make sure everything works.

```bash
curl -X POST https://gnomon-attention-worker.YOUR-SUBDOMAIN.workers.dev/beacon \
  -H "Content-Type: application/json" \
  -d '{
    "impression_id": "alx_test123",
    "campaign_id": "camp_test",
    "placement_id": "plc_test",
    "creative_id": "crv_test",
    "publisher_domain": "test.com",
    "device_type": "desktop",
    "timestamp_served": "2026-02-17T15:30:00Z",
    "timestamp_first_view": "2026-02-17T15:30:02Z",
    "timestamp_last_view": "2026-02-17T15:30:08Z",
    "total_time_in_view_sec": 5.2,
    "peak_continuous_view_sec": 5.2,
    "max_visibility_pct": 100,
    "avg_visibility_pct": 100,
    "visibility_sessions": 1,
    "tab_active": true,
    "tab_hidden_duration_sec": 0,
    "window_focused": true,
    "viewable_mrc": true,
    "viewable_gnomon_premium": true,
    "viewable_groupm": true,
    "attention_score": 89,
    "attention_band": "premium",
    "ad_load_type": "eager",
    "beacon_type": "final",
    "browser_support": true,
    "consent_status": "granted"
  }'
```

**Expected response:** Empty (status 204 No Content)

**Check the Google Sheet:** A new row should appear with the test data!

---

### Step 14: Update the Attention Snippet Config

Now that the Worker is deployed, update the snippet to use the real endpoint.

**Option A: Update test page**

Edit `test/test-page.html`:

```javascript
window.GNOMON_CONFIG = {
  beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon', // your Worker host
  campaignId: 'camp_test_local',
  // ... rest of config
};
```

**Option B: Update source snippet default**

Edit `src/gnomon.js`:

```javascript
const defaultConfig = {
  beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon', // your Worker host
  // ... rest of config
};
```

---

### Step 15: Test End-to-End

1. **Refresh the test page** (or open it fresh)
2. **Open browser console** (Cmd+Opt+J)
3. **Scroll to the ad**
4. **Wait 3-5 seconds**
5. **Navigate away** (close tab or go to another URL)
6. **Check the Google Sheet** → New row should appear!

You should see:
- ✅ Console: `"🚀 BEACON SENT"`
- ✅ Google Sheet: New row with your data
- ✅ All fields populated correctly

---

## Viewing Worker Logs

To see live logs from your deployed Worker:

```bash
cd worker

npx wrangler tail
```

This streams live logs. When a beacon is received, you'll see:
```
[2026-02-17 15:30:10] Successfully appended row to Google Sheet
```

If there are errors, they'll appear here too.

---

## Common Issues & Troubleshooting

### Issue: "Failed to get access token"

**Cause:** Private key or service account email is incorrect.

**Fix:**
1. Double-check the service account email
2. Re-copy the private key from the JSON file
3. Make sure it includes the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines
4. Reset the secret:
   ```bash
   npx wrangler secret put GOOGLE_PRIVATE_KEY
   ```

---

### Issue: "Sheets API error: 403 Forbidden"

**Cause:** Service account doesn't have permission to write to the Sheet.

**Fix:**
1. Go to your Google Sheet
2. Click **Share**
3. Make sure the service account email is listed with **Editor** permission
4. If not, add it again

---

### Issue: "Sheets API error: 404 Not Found"

**Cause:** Sheet ID is incorrect or the "RawData" tab doesn't exist.

**Fix:**
1. Double-check the Sheet ID
2. Make sure the tab is named exactly `RawData` (case-sensitive)
3. Reset the secret:
   ```bash
   npx wrangler secret put GOOGLE_SHEET_ID
   ```

---

### Issue: "Invalid payload: Missing required field"

**Cause:** The snippet is sending incomplete data.

**Fix:**
1. Check the console logs to see what's missing
2. Make sure the snippet is configured correctly
3. Check that `window.GNOMON_CONFIG` is set before the snippet loads.

---

### Issue: CORS error in browser

**Cause:** The Worker isn't returning CORS headers.

**Fix:**
This shouldn't happen with the provided Worker code, but if it does:
1. Check that the Worker deployed successfully
2. Try redeploying: `npx wrangler deploy`
3. Check the Worker logs: `npx wrangler tail`

---

## Cost & Limits

### Cloudflare Workers (Free Tier)
- ✅ **100,000 requests per day** - More than enough for MVP
- ✅ **10ms CPU time per request** - Our Worker uses <5ms typically
- ✅ **Global edge deployment** - Low latency from anywhere

**Need more?** Paid plan is $5/month for 10 million requests.

### Google Sheets API (Free)
- ✅ **300 requests per minute per project**
- ✅ **Unlimited read/write operations**

At 100K impressions per day = ~70 per minute → Well within limits.

---

## What's Next?

Now that the Worker is deployed and working:

1. ✅ **Test on the test page** → Verify data flows to Sheets
2. ✅ **Create summary tab in Google Sheet** → Add formulas for metrics
3. ✅ **Deploy on a live campaign** → Real impression data!
4. ✅ **Monitor for a week** → Check data quality
5. ✅ **Analyze results** → Prove the concept

---

## Updating the Worker

When you make changes to `index.js`:

```bash
cd worker

npx wrangler deploy
```

The new version deploys in seconds, no downtime.

---

## Security Notes

✅ **Secrets are encrypted** - Private key is stored securely in Cloudflare
✅ **No credentials in git** - wrangler.toml doesn't contain secrets
✅ **Service account scoped** - Only has Sheets access, nothing else
✅ **CORS allows any origin** - Necessary for beacons from publisher domains
✅ **No authentication on endpoint** - By design (fire-and-forget beacons)

**For production:** Consider adding basic rate limiting or request signing if needed.

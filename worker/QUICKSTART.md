# 🚀 Quick Start - Get Live Data in 30 Minutes

Follow this guide to go from zero to live attention data flowing into Google Sheets.

---

## ⏱️ Time Estimate: 30 minutes

- ✅ Steps 1-6: Google Cloud setup (10 min)
- ✅ Steps 7-9: Google Sheet setup (5 min)
- ✅ Steps 10-12: Deploy Worker (10 min)
- ✅ Steps 13-14: Test end-to-end (5 min)

---

## Prerequisites Checklist

- [ ] Google account
- [ ] Cloudflare account (sign up at [cloudflare.com](https://cloudflare.com) - free)
- [ ] Node.js installed (check: `node --version`)
- [ ] Terminal open

---

## Fast Track Commands

### 1. Install Wrangler & Login
```bash
npm install -g wrangler
wrangler login
```

### 2. Create Google Cloud Project
Go to: https://console.cloud.google.com/projectcreate
- Name: `Gnomon`
- Click Create

### 3. Enable Sheets API
Go to: https://console.cloud.google.com/apis/library/sheets.googleapis.com
- Click Enable

### 4. Create Service Account
Go to: https://console.cloud.google.com/iam-admin/serviceaccounts
- Click Create Service Account
- Name: `Gnomon Worker`
- Click Create → Continue → Done

### 5. Create Service Account Key
- Click on the service account
- Keys tab → Add Key → Create new key → JSON
- Download the JSON file → **SAVE IT!**

### 6. Create Google Sheet
Go to: https://sheets.google.com
- Create blank spreadsheet
- Name it: `Gnomon Data`
- Rename Sheet1 to: `RawData`
- Add header row (see below)

**Header row (paste into A1):**
```
timestamp_served	impression_id	campaign_id	placement_id	creative_id	publisher_domain	device_type	total_time_in_view_sec	peak_continuous_view_sec	max_visibility_pct	avg_visibility_pct	visibility_sessions	tab_active	window_focused	tab_hidden_duration_sec	viewable_mrc	viewable_gnomon_premium	viewable_groupm	attention_score	attention_band	ad_load_type	beacon_type	browser_support	consent_status
```

### 7. Share Sheet with Service Account
- Click Share
- Paste the service account email from the JSON file
  - Example: `gnomon-attention-worker@project-123456.iam.gserviceaccount.com`
- Set to Editor
- Uncheck "Notify people"
- Click Share

### 8. Get Sheet ID
From the URL:
```
https://docs.google.com/spreadsheets/d/[COPY_THIS_PART]/edit
```

### 9. Set Cloudflare Secrets
```bash
cd worker

# Service account email (from JSON: "client_email")
npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_EMAIL
# Paste the email, press Enter

# Private key (from JSON: "private_key")
npx wrangler secret put GOOGLE_PRIVATE_KEY
# Paste the ENTIRE private key including BEGIN/END lines, press Enter

# Sheet ID (from URL)
npx wrangler secret put GOOGLE_SHEET_ID
# Paste the Sheet ID, press Enter
```

### 10. Deploy Worker
```bash
npx wrangler deploy
```

Copy the Worker URL from the output:
```
https://gnomon-attention-worker.YOUR-NAME.workers.dev
```

### 11. Test with curl
```bash
curl -X POST https://gnomon-attention-worker.YOUR-NAME.workers.dev/beacon \
  -H "Content-Type: application/json" \
  -d '{"impression_id":"alx_test123","campaign_id":"camp_test","placement_id":"plc_test","creative_id":"crv_test","publisher_domain":"test.com","device_type":"desktop","timestamp_served":"2026-02-17T15:30:00Z","timestamp_first_view":"2026-02-17T15:30:02Z","timestamp_last_view":"2026-02-17T15:30:08Z","total_time_in_view_sec":5.2,"peak_continuous_view_sec":5.2,"max_visibility_pct":100,"avg_visibility_pct":100,"visibility_sessions":1,"tab_active":true,"tab_hidden_duration_sec":0,"window_focused":true,"viewable_mrc":true,"viewable_gnomon_premium":true,"viewable_groupm":true,"attention_score":89,"attention_band":"premium","ad_load_type":"eager","beacon_type":"final","browser_support":true,"consent_status":"granted"}'
```

**Check the Sheet → New row should appear!**

### 12. Update Test Page
Edit: `test/test-page.html`

Find this line:
```javascript
beaconEndpoint: 'MOCK',
```

Change to:
```javascript
beaconEndpoint: 'https://gnomon-attention-worker.YOUR-NAME.workers.dev/beacon',
```

### 13. Test End-to-End
```bash
open test/test-page.html
```

1. Open console (Cmd+Opt+J)
2. Scroll to ad
3. Wait 5 seconds
4. Close the tab
5. Check Google Sheet → New row!

---

## ✅ Success Checklist

- [ ] Worker deployed successfully
- [ ] curl test works (row appears in Sheet)
- [ ] Test page sends beacons (rows appear in Sheet)
- [ ] All fields populated correctly
- [ ] No errors in console

---

## 🎉 You're Live!

You now have:
- ✅ Attention snippet capturing data
- ✅ Cloudflare Worker receiving beacons
- ✅ Google Sheet storing data
- ✅ End-to-end flow working

---

## What's Next?

### Option 1: Analyze the Test Data
- Add Summary tab to Google Sheet (see GOOGLE_SHEET_SETUP.md)
- Create charts and metrics
- Understand the data structure

### Option 2: Deploy on Live Campaign
- Work with Ad Ops to select a campaign
- Add snippet to ad tag
- Monitor real impression data flowing in

### Option 3: Share with Stakeholders
- Export Sheet as PDF
- Show the test page demo
- Present the concept with real data

---

## Need Help?

**Worker not deploying?**
- Check: `npx wrangler whoami` (are you logged in?)
- Try: `npx wrangler logout` then `npx wrangler login`

**Sheet not updating?**
- Check: Service account has Editor permission on the Sheet
- Check: Sheet tab is named exactly "RawData"
- View logs: `npx wrangler tail`

**Beacon not sending?**
- Check: Browser console for errors
- Check: beaconEndpoint URL is correct
- Try: curl test to verify Worker works

**Private key not working?**
- Make sure you copied the ENTIRE key including BEGIN/END lines
- Try putting it all on one line
- Check for extra spaces or newlines

---

## Monitoring

**View live Worker logs:**
```bash
npx wrangler tail
```

**Check Worker status:**
```bash
npx wrangler deployments list
```

**Update Worker after code changes:**
```bash
npx wrangler deploy
```

---

## Production Checklist

Before deploying on a live campaign:

- [ ] Test with 100+ test impressions
- [ ] Verify all fields populate correctly
- [ ] Check for any errors in Worker logs
- [ ] Set up Google Sheet summary formulas
- [ ] Create a backup of the Sheet template
- [ ] Document the campaign IDs you'll use
- [ ] Coordinate with Ad Ops on tag placement
- [ ] Set debug: false in production config

---

## 📊 Bonus: Set Up Summary Dashboard

Once data is flowing, add these to your Google Sheet:

**Tab 2: Summary**
```
Average Gnomon Score: =AVERAGE(RawData!S:S)
MRC Rate: =COUNTIF(RawData!P:P,"TRUE")/COUNTA(RawData!P:P)
Premium Rate: =COUNTIF(RawData!Q:Q,"TRUE")/COUNTA(RawData!Q:Q)
```

**Tab 3: Publishers**
```
Publisher | Impressions | Avg Gnomon Score
example-news.co.uk | =COUNTIF(...) | =AVERAGEIF(...)
example-news.co.uk | =COUNTIF(...) | =AVERAGEIF(...)
```

Full formulas in: `GOOGLE_SHEET_SETUP.md`

---

## 🎓 Understanding the Data Flow

```
1. User lands on publisher page
   └─> Ad loads → Snippet initializes

2. User scrolls, tabs, focuses
   └─> Snippet tracks signals in real-time

3. User navigates away
   └─> Snippet sends beacon via sendBeacon()

4. Cloudflare Worker receives beacon
   └─> Validates payload
   └─> Authenticates with Google (JWT)
   └─> Appends row to Sheet

5. Google Sheet updates
   └─> New row appears
   └─> Summary formulas recalculate
   └─> Charts update automatically
```

---

## 🔐 Security Notes

✅ **Credentials are safe:**
- Private key stored encrypted in Cloudflare
- Never committed to git
- Service account has minimal permissions (Sheets only)

✅ **Data is private:**
- Sheet is private by default (only you can see it)
- Worker endpoint is public but doesn't expose credentials
- No PII is collected by the snippet

✅ **For production:**
- Consider adding request signing
- Set up rate limiting if needed
- Monitor for abuse

---

## Cost Breakdown

**Total cost: £0**

- Cloudflare Workers: Free (up to 100K requests/day)
- Google Sheets API: Free (unlimited)
- Google Cloud Project: Free (no compute/storage used)

**If you scale:**
- Cloudflare paid: $5/month for 10M requests
- Still cheaper than Lumen/Adelaide per-impression fees!

---

## Troubleshooting Commands

```bash
# Check you're logged in
npx wrangler whoami

# View secrets (doesn't show values, just names)
npx wrangler secret list

# Update a secret
npx wrangler secret put SECRET_NAME

# View live logs
npx wrangler tail

# Redeploy
npx wrangler deploy

# Check deployment status
npx wrangler deployments list
```

---

## 📞 Support

**Documentation:**
- Full setup: `worker/README.md`
- Sheet formulas: `worker/GOOGLE_SHEET_SETUP.md`
- Snippet docs: `src/gnomon.js` (well-commented)

**External Resources:**
- Cloudflare Workers: https://developers.cloudflare.com/workers/
- Google Sheets API: https://developers.google.com/sheets/api
- Service Account Auth: https://developers.google.com/identity/protocols/oauth2/service-account

---

**You're all set! Go get some data! 🚀📊**

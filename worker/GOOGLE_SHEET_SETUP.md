# Google Sheet Setup - Summary Dashboard

Once data starts flowing into the "RawData" tab, create these additional tabs for analysis.

---

## Tab 2: Summary Dashboard

Create a new tab called **"Summary"** with these formulas:

### Basic Metrics

| Metric | Formula | Cell |
|--------|---------|------|
| **Total Impressions** | `=COUNTA(RawData!B:B)-1` | A2 |
| **Measurable Impressions** | `=COUNTIF(RawData!W:W, "TRUE")` | A3 |
| **Data Capture Rate** | `=A3/A2` | A4 |
| | | |
| **Average Gnomon Score** | `=AVERAGE(RawData!S:S)` | B2 |
| **Median Gnomon Score** | `=MEDIAN(RawData!S:S)` | B3 |
| **Std Dev Gnomon Score** | `=STDEV(RawData!S:S)` | B4 |
| | | |
| **Avg Time-in-View** | `=AVERAGE(RawData!H:H)` | C2 |
| **Median Time-in-View** | `=MEDIAN(RawData!H:H)` | C3 |
| **Max Time-in-View** | `=MAX(RawData!H:H)` | C4 |

### Viewability Rates

| Standard | Formula | Cell |
|----------|---------|------|
| **MRC Viewability** | `=COUNTIF(RawData!P:P,"TRUE")/COUNTA(RawData!P:P)` | D2 |
| **Gnomon Premium Rate** | `=COUNTIF(RawData!Q:Q,"TRUE")/COUNTA(RawData!Q:Q)` | D3 |
| **GroupM Rate** | `=COUNTIF(RawData!R:R,"TRUE")/COUNTA(RawData!R:R)` | D4 |

### Attention Band Distribution

| Band | Formula | Cell |
|------|---------|------|
| **% Premium** (80-100) | `=COUNTIF(RawData!T:T,"premium")/COUNTA(RawData!T:T)` | E2 |
| **% High** (60-79) | `=COUNTIF(RawData!T:T,"high")/COUNTA(RawData!T:T)` | E3 |
| **% Moderate** (30-59) | `=COUNTIF(RawData!T:T,"moderate")/COUNTA(RawData!T:T)` | E4 |
| **% Low** (10-29) | `=COUNTIF(RawData!T:T,"low")/COUNTA(RawData!T:T)` | E5 |
| **% Negligible** (0-9) | `=COUNTIF(RawData!T:T,"negligible")/COUNTA(RawData!T:T)` | E6 |

### Engagement Metrics

| Metric | Formula | Cell |
|--------|---------|------|
| **Avg Visibility %** | `=AVERAGE(RawData!K:K)` | F2 |
| **Avg Sessions** | `=AVERAGE(RawData!L:L)` | F3 |
| **Tab Hidden Rate** | `=COUNTIF(RawData!M:M,"FALSE")/COUNTA(RawData!M:M)` | F4 |
| **Window Blur Rate** | `=COUNTIF(RawData!N:N,"FALSE")/COUNTA(RawData!N:N)` | F5 |

---

## Tab 3: Publisher Breakdown

Create a pivot table or use these formulas:

### Publisher Analysis Table

**Headers (Row 1):**
| A | B | C | D | E | F |
|---|---|---|---|---|---|
| Publisher | Impressions | Avg Gnomon Score | Avg Time | Premium Rate | MRC Rate |

**Row 2 (example for example-news.co.uk):**

| Formula | Cell | What it does |
|---------|------|--------------|
| `example-news.co.uk` | A2 | Publisher name (manual or use UNIQUE) |
| `=COUNTIF(RawData!F:F, A2)` | B2 | Count impressions for this publisher |
| `=AVERAGEIF(RawData!F:F, A2, RawData!S:S)` | C2 | Avg Gnomon Score for this publisher |
| `=AVERAGEIF(RawData!F:F, A2, RawData!H:H)` | D2 | Avg time-in-view |
| `=COUNTIFS(RawData!F:F, A2, RawData!Q:Q, "TRUE")/COUNTIF(RawData!F:F, A2)` | E2 | Premium rate |
| `=COUNTIFS(RawData!F:F, A2, RawData!P:P, "TRUE")/COUNTIF(RawData!F:F, A2)` | F2 | MRC rate |

**Copy Row 2 down** for each publisher in your campaign.

**Pro tip:** Use `=UNIQUE(RawData!F:F)` to automatically list all publishers, then drag formulas across.

---

## Tab 4: Device Analysis

Similar structure:

| Device | Impressions | Avg Gnomon Score | Avg Time | Premium Rate |
|--------|-------------|---------|----------|--------------|
| `desktop` | `=COUNTIF(RawData!G:G, "desktop")` | `=AVERAGEIF(RawData!G:G, "desktop", RawData!S:S)` | ... | ... |
| `mobile` | `=COUNTIF(RawData!G:G, "mobile")` | ... | ... | ... |
| `tablet` | `=COUNTIF(RawData!G:G, "tablet")` | ... | ... | ... |

---

## Tab 5: Creative Analysis

If you have multiple creatives:

| Creative | Impressions | Avg Gnomon Score | Avg Time | Premium Rate |
|----------|-------------|---------|----------|--------------|
| `=RawData!E2` | `=COUNTIF(RawData!E:E, A2)` | `=AVERAGEIF(RawData!E:E, A2, RawData!S:S)` | ... | ... |

Or use a pivot table for easier management.

---

## Tab 6: Time Series (Gnomon Score Over Time)

To see how attention changes day-by-day:

**Formulas:**

1. **Extract date from timestamp:**
   - In a helper column (e.g., RawData column Y), add:
   - `=DATE(YEAR(A2), MONTH(A2), DAY(A2))`
   - Drag down for all rows

2. **Create daily summary:**
   - In a new tab "Daily":
   - Column A: Dates (use `=UNIQUE(RawData!Y:Y)`)
   - Column B: `=AVERAGEIF(RawData!Y:Y, A2, RawData!S:S)` → Avg Gnomon Score for that day
   - Column C: `=COUNTIF(RawData!Y:Y, A2)` → Impressions that day

3. **Insert a line chart:**
   - Select columns A and B
   - Insert → Chart → Line chart
   - Title: "Gnomon Score Over Time"

---

## Charts to Create

### Chart 1: Attention Band Distribution (Pie Chart)

**Data:**
- Use the Summary tab, cells E2:E6 (band percentages)
- Labels: premium, high, moderate, low, negligible

**Chart:**
- Insert → Chart → Pie chart
- Title: "Attention Band Distribution"
- Show percentages on slices

---

### Chart 2: Viewability Comparison (Bar Chart)

**Data:**
- X-axis: MRC, Gnomon Premium, GroupM
- Y-axis: Percentages from Summary tab (D2:D4)

**Chart:**
- Insert → Chart → Column chart
- Title: "Viewability Rate Comparison"
- Y-axis: 0% to 100%

---

### Chart 3: Gnomon Score by Publisher (Bar Chart)

**Data:**
- From "Publisher Breakdown" tab
- X-axis: Publisher names
- Y-axis: Avg Gnomon Score

**Chart:**
- Insert → Chart → Bar chart (horizontal)
- Title: "Average Gnomon Score by Publisher"
- Sort: High to low

---

### Chart 4: Time-in-View Distribution (Histogram)

**Data:**
- RawData column H (total_time_in_view_sec)

**Chart:**
- Insert → Chart → Histogram
- Title: "Time-in-View Distribution"
- X-axis: Time buckets (0-2s, 2-5s, 5-10s, 10s+)
- Y-axis: Count of impressions

---

## Conditional Formatting

Make the data easier to scan:

### Format 1: Gnomon Score (Color Scale)

1. Select RawData column S (attention_score)
2. Format → Conditional formatting
3. Format rules: Color scale
   - Min value (0): Red
   - Midpoint (50): Yellow
   - Max value (100): Green

### Format 2: Viewability Flags (TRUE/FALSE)

1. Select RawData columns P, Q, R (viewability flags)
2. Format → Conditional formatting
3. Format cells if... "Text is exactly" → "TRUE"
   - Background: Light green
4. Add another rule for "FALSE"
   - Background: Light red

### Format 3: Attention Bands

1. Select RawData column T (attention_band)
2. Format → Conditional formatting
3. Create rules for each band:
   - "premium" → Dark green background
   - "high" → Light green background
   - "moderate" → Yellow background
   - "low" → Orange background
   - "negligible" → Red background

---

## Data Validation

To catch errors early:

### Validate Gnomon Score Range

1. Select RawData column S
2. Data → Data validation
3. Criteria: Number between 0 and 100
4. On invalid data: Reject input

### Validate Timestamps

1. Select RawData column A (timestamp_served)
2. Data → Data validation
3. Criteria: Date is valid date
4. On invalid data: Show warning

---

## Pro Tips

### Freeze Header Row

1. Select row 2
2. View → Freeze → 1 row
3. Now you can scroll and always see column headers

### Filter Views

1. Select the header row (row 1)
2. Data → Create a filter
3. Now you can filter by publisher, device, attention band, etc.

### Named Ranges

Create named ranges for cleaner formulas:

1. Select RawData column S (attention_score)
2. Data → Named ranges
3. Name it: `AttentionScores`
4. Now use: `=AVERAGE(AttentionScores)` instead of `=AVERAGE(RawData!S:S)`

---

## Example: Complete Summary Tab Layout

```
┌──────────────────────────────────────────────────────────────┐
│                   GNOMON SUMMARY                    │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  IMPRESSIONS                    ATTENTION SCORE               │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━   ━━━━━━━━━━━━━━━━━━━━━━━━━━━  │
│  Total:           12,450        Average:        71            │
│  Measurable:      11,982        Median:         68            │
│  Capture Rate:    96.2%         Std Dev:        18            │
│                                                               │
│  VIEWABILITY STANDARDS          ATTENTION BANDS               │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━   ━━━━━━━━━━━━━━━━━━━━━━━━━━━  │
│  MRC Baseline:    89%           Premium:        28%           │
│  Gnomon Premium:  67%           High:           39%           │
│  GroupM:          12%           Moderate:       24%           │
│                                  Low:            7%            │
│  TIME-IN-VIEW                    Negligible:     2%           │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━                                 │
│  Average:         4.8s          [PIE CHART]                   │
│  Median:          4.2s                                        │
│  Max:             18.3s                                       │
│                                                               │
│  ENGAGEMENT                                                   │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━                                 │
│  Avg Visibility:  82%                                         │
│  Avg Sessions:    1.4                                         │
│  Tab Hidden:      12% of time                                │
│  Window Blur:     8% of time                                 │
└──────────────────────────────────────────────────────────────┘
```

Use text formatting, borders, and colors to make it visually appealing!

---

## Sharing the Sheet

For presentations:

1. **Publish to web:**
   - File → Share → Publish to web
   - Choose the "Summary" tab
   - Copy the link

2. **Export as PDF:**
   - File → Download → PDF
   - Choose specific tabs

3. **Embed charts:**
   - Click on a chart
   - Three dots → Publish chart
   - Embed in a slide deck or website

---

## Next Level: Google Data Studio

Once you have data flowing, create a **Google Data Studio dashboard** for even better visualization:

1. Go to [datastudio.google.com](https://datastudio.google.com)
2. Create → Data source → Google Sheets
3. Select your "RawData" tab
4. Build interactive dashboards with:
   - Time series charts
   - Scorecards (big number displays)
   - Tables with drill-down
   - Filters by publisher, device, date range

This becomes your **client-facing attention report**!

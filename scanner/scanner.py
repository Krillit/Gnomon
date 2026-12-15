#!/usr/bin/env python3
"""
Gnomon Batch Scanner v1.0
------------------------------
Headless Playwright browser scanner for modelled Gnomon Scores.
Visits publisher pages, detects ad slots, applies the Gnomon Score formula,
writes results to Railway PostgreSQL.

This is the MODELLED path — companion to the live JS tag (Supabase) path.

Usage:
  python3 scanner.py domains.csv [campaign_id]
  python3 scanner.py example-news.co.uk,example.org [campaign_id]

Requirements:
  pip install playwright psycopg2-binary python-dotenv
  python3 -m playwright install chromium

Environment:
  DATABASE_URL — Railway PostgreSQL connection string (set in .env)
"""

import os, sys, math, asyncio
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from scoring import load_scoring
SCORING = load_scoring()
from collections import defaultdict

import psycopg2
from psycopg2.extras import execute_values
from dotenv import load_dotenv
from playwright.async_api import async_playwright, TimeoutError as PWTimeout

load_dotenv(Path(__file__).parent / ".env")
DATABASE_URL = os.environ["DATABASE_URL"]

# ============================================================
# DEVICE PROFILE — desktop only for now
# Add mobile/tablet profiles here when scaling to multi-device
# ============================================================
DEVICE = {
    "name":            "desktop",
    "width":           1280,
    "height":          720,
    "ua":              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "dwell_display":   4.0,      # seconds — deliberate mouse-scroll dwell prior
    "dwell_video":     5.0,
    "scroll_decay":    0.70,     # 70% of users reach 100% of page on desktop
    "muted_video_cap": 50,       # outstream autoplay muted cap
}

# ============================================================
# SLOT SCANNER — injected into each page via evaluate()
# Detects display and video ad slots using multiple strategies:
#   1. Style-dimension matching (most reliable for DM-style publishers)
#   2. GPT div ID prefix matching (standard GAM)
#   3. Custom slot IDs (prefixes passed per domain)
#   4. Video element detection (multiple selectors + ratio heuristics)
# ============================================================
SLOT_SCANNER_JS = """
(() => {
  const slots   = [];
  const pageH   = document.documentElement.scrollHeight;
  const viewH   = window.innerHeight;
  const scrollY = window.scrollY;
  const displaySizes = [[970,250],[728,90],[300,600],[300,250],[160,600],[320,50],[320,100]];

  // Strategy 1: inline style width/height matching known ad sizes
  document.querySelectorAll('[style]').forEach(el => {
    const s  = el.getAttribute('style') || '';
    const wm = s.match(/width:\\s*(\\d+)px/);
    const hm = s.match(/height:\\s*(\\d+)px/);
    if (!wm || !hm) return;
    const [w, h] = [parseInt(wm[1]), parseInt(hm[1])];
    if (!displaySizes.some(([aw,ah]) => Math.abs(w-aw)<15 && Math.abs(h-ah)<15)) return;
    const r   = el.getBoundingClientRect();
    const top = Math.round(r.top + scrollY);
    slots.push({ id: el.id || 'display_'+slots.length, format:'display', type:'style-dim',
      w, h, size:w+'x'+h, top, fold: r.top < viewH ? 'above':'below',
      video_context:null, muted_state:null });
  });

  // Strategy 2: GPT div IDs (standard Google Ad Manager)
  document.querySelectorAll('div[id^="div-gpt-ad"]').forEach(el => {
    const r = el.getBoundingClientRect();
    const top = Math.round(r.top + scrollY);
    if (r.width < 80) return;
    const w = Math.round(r.width), h = Math.round(r.height);
    slots.push({ id: el.id, format:'display', type:'gpt', w, h, size:w+'x'+h,
      top, fold: r.top < viewH ? 'above':'below', video_context:null, muted_state:null });
  });

  // Strategy 3: custom slot IDs (aps-, dfp-, and generic slot prefixes)
  const customPrefixes = ['aps-', 'dfp-', 'ad-slot-', 'ad_slot_', 'adslot'];
  customPrefixes.forEach(prefix => {
    document.querySelectorAll(`[id^="${prefix}"]`).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 30) return;
      const top = Math.round(r.top + scrollY);
      const w = Math.round(r.width), h = Math.round(r.height);
      slots.push({ id: el.id, format:'display', type:'custom-id', w, h, size:w+'x'+h,
        top, fold: r.top < viewH ? 'above':'below', video_context:null, muted_state:null });
    });
  });

  // Strategy 4: video slot detection
  const videoEls = new Set();
  ['video','[id*="player"]','[class*="player"]','[class*="mol-video"]',
   '[class*="jw-video"],[class*="jw-player"]','iframe[src*="jwplayer"]',
   'iframe[src*="youtube"]','[data-video-id]','[class*="outstream"]',
   '[class*="video-ad"]','[id*="video-ad"]'].forEach(sel => {
    try { document.querySelectorAll(sel).forEach(el => videoEls.add(el)); } catch(e){}
  });

  document.querySelectorAll('div,aside,section').forEach(el => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (w < 200 || h < 100) return;
    const ratio = w / h;
    if (Math.abs(ratio - 1.778) < 0.12 || Math.abs(ratio - 1.333) < 0.1) {
      const cls = (el.className && typeof el.className === 'string') ? el.className : '';
      const id  = el.id || '';
      if ((cls+id).match(/video|player|media|stream|embed/i)) videoEls.add(el);
    }
  });

  videoEls.forEach(el => {
    const r   = el.getBoundingClientRect();
    const top = Math.round(r.top + scrollY);
    const w   = Math.round(r.width  || el.offsetWidth  || 0);
    const h   = Math.round(r.height || el.offsetHeight || 0);
    if (w < 150 || h < 80) return;
    if (w > 1200 && h > 2000) return;
    const cls = (el.className && typeof el.className === 'string') ? el.className : '';
    const id  = el.id || '';
    const isOutstream = !!((cls+id).match(/outstream|sidebar|rail|sticky|float/i) ||
      el.hasAttribute('autoplay') ||
      (el.querySelector && el.querySelector('video[autoplay]')) ||
      (el.tagName==='VIDEO' && el.hasAttribute('autoplay')));
    const isInstream = !isOutstream && !!((cls+id).match(/instream|article|body|embed|feature/i) ||
      (el.closest && el.closest('article,.article-body,.mol-article')));
    const vc = isOutstream ? 'outstream_autoplay'
             : isInstream  ? 'instream_user_initiated'
             : 'outstream_autoplay';
    const muted = el.tagName==='VIDEO'
      ? (el.muted || el.volume===0)
      : ((cls+id).match(/muted|autoplay/i) ? true : null);
    slots.push({ id: el.id || 'video_'+slots.length, format:'video', type:el.tagName.toLowerCase(),
      w, h, size:w+'x'+h, top, fold: r.top < viewH ? 'above':'below',
      video_context:vc, muted_state:muted });
  });

  // Deduplicate by position bucket (same size + same ~80px position = same slot)
  const seen = new Set();
  const unique = slots.filter(s => {
    const key = s.format+'_'+s.w+'x'+s.h+'_'+Math.round(s.top/80)*80;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { slots: unique, pageH, viewH, adDensity: unique.length,
           pageDepth: parseFloat((pageH/viewH).toFixed(1)) };
})()
"""

# ============================================================
# Gnomon Score FORMULA — exact replica of gnomon.min.js v0.3.1
# ============================================================
def scroll_reach(fold_depth_pct, scroll_decay):
    """Probability a real user scrolls far enough to reach this slot."""
    return round(max(0.0, 1.0 - (fold_depth_pct / 100) * (1.0 - scroll_decay)), 3)

def compute_gnomon_score(slot, page_h, view_h, ad_density, campaign_id, time_window, page_url):
    dp   = DEVICE
    fmt  = slot["format"]
    top  = slot["top"]
    vc   = slot.get("video_context") or "outstream_autoplay"
    muted = slot.get("muted_state")

    # Visibility estimate → snap to Gnomon Score bucket boundaries
    vis_pct = min(100, round((min(slot["h"], view_h) / view_h) * 100))
    if   vis_pct >= 90: vis_pct = 100
    elif vis_pct >= 70: vis_pct = 75
    elif vis_pct >= 45: vis_pct = 50
    else:               vis_pct = 25

    t = dp["dwell_video"] if fmt == "video" else dp["dwell_display"]

    # Core formula (40/25/20/10/5 weights)
    time_score    = round(min(100, (1 - math.exp(-t / SCORING["timeCurveSeconds"])) * 100), 1)
    vis_score     = (0 if vis_pct < 50 else 30 if vis_pct < 75 else 60 if vis_pct < 100 else 100)
    active_score  = 100
    session_score = 100
    min_dur       = 3.0 if fmt == "video" else 2.0
    mrc_ok        = vis_pct >= 50 and t >= (2.0 if fmt == "video" else 1.0)
    premium_ok    = vis_pct >= 75 and t >= min_dur
    prem_bonus    = 100 if premium_ok else 0

    weights = SCORING["weights"]
    raw_score = (time_score*weights["time"] + vis_score*weights["visibility"] + active_score*weights["active"] +
               session_score*weights["session"] + prem_bonus*weights["premium"])

    if not mrc_ok:       score = float(SCORING["floors"]["notMrc"])
    elif not premium_ok: score = min(raw_score, float(SCORING["floors"]["mrcNotPremiumCap"]))
    else:                score = raw_score

    # Video caps
    video_cap = "none"
    if fmt == "video":
        muted_cap = dp["muted_video_cap"]
        if vc == "outstream_autoplay":
            if muted is True:
                hard_cap = max(20, muted_cap - 15)
                if score > hard_cap: score = float(hard_cap); video_cap = f"muted_confirmed cap {hard_cap}"
            else:
                if score > muted_cap: score = float(muted_cap); video_cap = f"outstream_autoplay cap {muted_cap}"
        elif vc == "instream_user_initiated":
            video_cap = "none (instream uncapped)"

    density_penalty = round(min(25, (ad_density - 1) * 3) * 0.3, 1)
    gnomon_score       = round(max(0, score - density_penalty), 1)
    fold_depth_pct  = round((top / page_h) * 100, 1) if page_h else 0.0
    reach_prob      = scroll_reach(fold_depth_pct, dp["scroll_decay"])

    def band(s):
        bands = SCORING["bands"]
        if s >= bands["premium"]: return "Premium"
        elif s >= bands["high"]: return "High"
        elif s >= bands["moderate"]: return "Moderate"
        elif s >= bands["low"]: return "Low"
        else: return "Negligible"

    return {
        "crawled_at":              datetime.now(timezone.utc),
        "campaign_id":             campaign_id,
        "crawl_time_window":       time_window,
        "publisher_domain":        page_url.split("/")[2] if "/" in page_url else page_url,
        "page_url":                page_url,
        "slot_id":                 slot["id"],
        "ad_format":               fmt.upper(),
        "ad_size":                 slot["size"],
        "video_context":           vc if fmt == "video" else "—",
        "muted_observed":          ("Yes" if muted is True else "No" if muted is False else "Unknown") if fmt == "video" else "—",
        "fold_position":           slot["fold"],
        "top_px":                  top,
        "fold_depth_pct":          fold_depth_pct,
        "page_depth_ratio":        round(page_h / view_h, 1) if view_h else 0,
        "ad_density":              ad_density,
        "dwell_sec":               t,
        "time_score":              time_score,
        "max_visibility_pct":      vis_pct,
        "vis_score":               vis_score,
        "tab_active":              True,
        "window_focused":          True,
        "active_score":            active_score,
        "visibility_sessions":     1,
        "session_score":           session_score,
        "gnomon_premium_met":      premium_ok,
        "premium_bonus":           prem_bonus,
        "viewable_mrc":            mrc_ok,
        "viewable_gnomon_premium": premium_ok,
        "viewable_groupm":         vis_pct >= 100 and t >= 1,
        "gnomon_score_raw":                 round(raw_score, 1),
        "video_cap_applied":       video_cap,
        "density_penalty":         density_penalty,
        "gnomon_score":               gnomon_score,
        "gnomon_score_reach_adjusted":      round(gnomon_score * reach_prob, 1),
        "scroll_reach_prob":       reach_prob,
        "gnomon_band":                band(gnomon_score),
        "device":                  dp["name"],
        "viewport_width":          dp["width"],
        "viewport_height":         dp["height"],
        "measurement_method":      "modeled",
    }

# ============================================================
# DATABASE
# ============================================================
def save_rows(rows, run_id):
    if not rows:
        return
    for r in rows:
        r["run_id"] = run_id
    cols = list(rows[0].keys())
    sql  = f"INSERT INTO modeled_placements ({','.join(cols)}) VALUES %s"
    vals = [tuple(r[c] for c in cols) for r in rows]
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    execute_values(cur, sql, vals)
    conn.commit()
    cur.close()
    conn.close()

def create_scan_run(run_id, campaign_id, time_window, total_domains):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        INSERT INTO scan_runs (run_id, campaign_id, time_window, device, total_domains, status)
        VALUES (%s, %s, %s, %s, %s, 'running')
        ON CONFLICT (run_id) DO NOTHING
    """, (run_id, campaign_id, time_window, DEVICE["name"], total_domains))
    conn.commit()
    cur.close()
    conn.close()

def finish_scan_run(run_id, scanned, failed, no_slots, slots_found, rows_saved):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        UPDATE scan_runs SET
          finished_at       = NOW(),
          domains_scanned   = %s,
          domains_failed    = %s,
          domains_no_slots  = %s,
          total_slots_found = %s,
          total_rows_saved  = %s,
          status            = 'complete'
        WHERE run_id = %s
    """, (scanned, failed, no_slots, slots_found, rows_saved, run_id))
    conn.commit()
    cur.close()
    conn.close()

def log_error(run_id, domain, url, error_type, message):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        INSERT INTO scan_errors (run_id, domain, page_url, error_type, error_message)
        VALUES (%s, %s, %s, %s, %s)
    """, (run_id, domain, url, error_type, str(message)[:500]))
    conn.commit()
    cur.close()
    conn.close()

# ============================================================
# SCANNER
# ============================================================
async def scan_domain(browser, url, campaign_id, time_window, run_id, semaphore):
    async with semaphore:
        domain = url.split("/")[2] if "/" in url else url
        print(f"  Scanning {domain} ...", flush=True)
        page = await browser.new_page(
            viewport={"width": DEVICE["width"], "height": DEVICE["height"]},
            user_agent=DEVICE["ua"],
        )
        rows = []
        error_type = None
        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=30000)
            await page.wait_for_timeout(2000)
            for _ in range(4):
                await page.evaluate("window.scrollBy(0, window.innerHeight * 0.8)")
                await page.wait_for_timeout(800)
            await page.evaluate("window.scrollTo(0, 0)")
            await page.wait_for_timeout(500)

            result     = await page.evaluate(SLOT_SCANNER_JS)
            slots      = result.get("slots", [])
            page_h     = result.get("pageH", 1)
            view_h     = result.get("viewH", 720)
            ad_density = result.get("adDensity", len(slots))

            if not slots:
                print(f"    No ad slots detected on {domain}")
                log_error(run_id, domain, url, "no_slots", "Scanner found 0 ad slots")
            else:
                for slot in slots:
                    rows.append(compute_gnomon_score(slot, page_h, view_h, ad_density,
                                            campaign_id, time_window, url))
                d_rows = [r for r in rows if r["ad_format"] == "DISPLAY"]
                v_rows = [r for r in rows if r["ad_format"] == "VIDEO"]
                d_avg  = round(sum(r["gnomon_score"] for r in d_rows) / len(d_rows), 1) if d_rows else "—"
                v_avg  = round(sum(r["gnomon_score"] for r in v_rows) / len(v_rows),   1) if v_rows else "—"
                all_avg = round(sum(r["gnomon_score"] for r in rows) / len(rows), 1)
                print(f"    {domain} — {len(slots)} slots | Display: {d_avg} | Video: {v_avg} | Overall: {all_avg}")

        except PWTimeout:
            print(f"    TIMEOUT: {domain}")
            log_error(run_id, domain, url, "timeout", "Page load timed out after 30s")
        except Exception as e:
            msg = str(e)
            if "ERR_NAME_NOT_RESOLVED" in msg:   error_type = "dns_error"
            elif "ERR_CERT" in msg:               error_type = "ssl_error"
            elif "net::" in msg:                  error_type = "network_error"
            else:                                 error_type = "exception"
            print(f"    ERROR ({error_type}): {domain}")
            log_error(run_id, domain, url, error_type, msg[:300])
        finally:
            await page.close()

        return rows

async def run(domains, campaign_id):
    now         = datetime.now(timezone.utc)
    hour        = now.hour
    time_window = "morning" if hour < 12 else "midday" if hour < 17 else "evening"
    run_id      = f"run_{now.strftime('%Y%m%d')}_{time_window}_{DEVICE['name']}"

    print(f"\nRun ID:   {run_id}")
    print(f"Campaign: {campaign_id}")
    print(f"Window:   {time_window} | Device: {DEVICE['name']}")
    print(f"Domains:  {len(domains)}\n")

    create_scan_run(run_id, campaign_id, time_window, len(domains))

    semaphore = asyncio.Semaphore(5)
    all_rows  = []
    failed    = 0
    no_slots  = 0

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        tasks   = [scan_domain(browser, url, campaign_id, time_window, run_id, semaphore)
                   for url in domains]
        results = await asyncio.gather(*tasks)
        await browser.close()

    for i, rows in enumerate(results):
        if not rows:
            no_slots += 1
        all_rows.extend(rows)

    if all_rows:
        save_rows(all_rows, run_id)
        print(f"\nSaved {len(all_rows)} slot records to Railway Postgres")

    finish_scan_run(run_id,
                    scanned   = len(domains),
                    failed    = failed,
                    no_slots  = no_slots,
                    slots_found = len(all_rows),
                    rows_saved  = len(all_rows))

    # Summary table
    by_domain = defaultdict(list)
    for r in all_rows:
        by_domain[r["publisher_domain"]].append(r)

    print("\n--- CROSS-DOMAIN SUMMARY ---")
    print(f"{'Domain':<35} {'Slots':>5} {'Display':>9} {'Video':>7} {'Overall':>9} {'Band':<12}")
    print("-" * 80)
    for domain, rows in sorted(by_domain.items(), key=lambda x: -sum(r["gnomon_score"] for r in x[1])/len(x[1])):
        d = [r for r in rows if r["ad_format"] == "DISPLAY"]
        v = [r for r in rows if r["ad_format"] == "VIDEO"]
        d_avg   = round(sum(r["gnomon_score"] for r in d) / len(d), 1) if d else None
        v_avg   = round(sum(r["gnomon_score"] for r in v) / len(v), 1) if v else None
        all_avg = round(sum(r["gnomon_score"] for r in rows) / len(rows), 1)
        band    = rows[0]["gnomon_band"] if rows else "—"
        print(f"{domain:<35} {len(rows):>5} {str(d_avg) if d_avg else '—':>9} {str(v_avg) if v_avg else '—':>7} {all_avg:>9} {band:<12}")

    print(f"\nTotal slots: {len(all_rows)} | Run ID: {run_id}")
    print("Method: MODELED (headless browser) — not live JS tag data")


if __name__ == "__main__":
    import csv

    campaign_id = sys.argv[2] if len(sys.argv) > 2 else "discovery"
    raw_domains = []

    if len(sys.argv) > 1 and sys.argv[1].endswith(".csv"):
        with open(sys.argv[1]) as f:
            reader = csv.reader(f)
            for row in reader:
                if row:
                    d = row[0].strip().rstrip("/")
                    if not d.startswith("http"):
                        d = "https://" + d
                    raw_domains.append(d)
    else:
        for d in (sys.argv[1].split(",") if len(sys.argv) > 1 else []):
            d = d.strip().rstrip("/")
            if not d.startswith("http"):
                d = "https://" + d
            raw_domains.append(d)

    if not raw_domains:
        print("Usage: python3 scanner.py domains.csv [campaign_id]")
        print("   or: python3 scanner.py domain1.com,domain2.com [campaign_id]")
        sys.exit(1)

    asyncio.run(run(raw_domains, campaign_id))

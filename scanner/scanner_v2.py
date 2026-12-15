#!/usr/bin/env python3
"""
Gnomon Batch Scanner v2.1 — auto headless Chrome edition
-------------------------------------------------------------
Automatically launches headless Chrome in the background.
No visible browser window required — runs fully unattended.
Falls back to user's real Chrome if headless fails.

Usage:
  python3 scanner_v2.py domains.csv [campaign_id] [--device desktop|mobile|tablet|all]
  python3 scanner_v2.py example-news.co.uk,example.org campaign_id --device all
  Add --simulate-consent only to inject a fake CMP. It is off by default.

Requirements:
  pip install psycopg2-binary python-dotenv
  Google Chrome must be installed (headless mode auto-launched)

Environment:
  DATABASE_URL — Railway PostgreSQL connection string (set in .env)
"""

import os, sys, math, time, csv, subprocess, json, signal, urllib.request, atexit
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from scoring import load_scoring
SCORING = load_scoring()
from collections import defaultdict

# ============================================================
# HEADLESS CHROME — auto-launched, no visible window
# ============================================================
HEADLESS_PORT    = 9223   # separate port — never conflicts with user's real Chrome
def chrome_profile_dir():
    # Persistent cookies and fingerprint for the headless browser.
    return Path.home() / ".gnomon" / "chrome-profile"

CHROME_PROFILE   = chrome_profile_dir()  # persistent cookies/fingerprint
_headless_proc   = None   # track process for cleanup

CHROME_BINS = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
]

def find_chrome():
    for path in CHROME_BINS:
        if Path(path).exists():
            return path
    raise RuntimeError("Chrome not found. Install Google Chrome.")

def ensure_headless_chrome():
    """Auto-launch headless Chrome on HEADLESS_PORT if not already running.
    Uses a persistent profile so cookies/fingerprint accumulate over time.
    Returns the CDP WebSocket URL."""
    global _headless_proc

    # Already running?
    try:
        data = urllib.request.urlopen(
            f"http://localhost:{HEADLESS_PORT}/json/version", timeout=3
        ).read()
        ws_url = json.loads(data)["webSocketDebuggerUrl"]
        print(f"  [Chrome] Headless already running on port {HEADLESS_PORT}")
        return ws_url
    except Exception:
        pass

    CHROME_PROFILE.mkdir(parents=True, exist_ok=True)
    chrome_bin = find_chrome()
    print(f"  [Chrome] Launching headless on port {HEADLESS_PORT} (profile: {CHROME_PROFILE})")

    _headless_proc = subprocess.Popen(
        [
            chrome_bin,
            "--headless=new",
            f"--remote-debugging-port={HEADLESS_PORT}",
            f"--user-data-dir={CHROME_PROFILE}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            "--disable-sync",
            "--disable-translate",
            "--mute-audio",
            "--disable-background-networking",
            "--disable-blink-features=AutomationControlled",
            "--disable-features=IsolateOrigins,site-per-process",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # Register cleanup on exit
    atexit.register(_cleanup_headless)

    # Wait up to 20s for it to come up
    deadline = time.time() + 20
    while time.time() < deadline:
        try:
            data = urllib.request.urlopen(
                f"http://localhost:{HEADLESS_PORT}/json/version", timeout=2
            ).read()
            ws_url = json.loads(data)["webSocketDebuggerUrl"]
            print(f"  [Chrome] Ready (PID {_headless_proc.pid})")
            return ws_url
        except Exception:
            time.sleep(0.5)

    raise RuntimeError(f"Headless Chrome didn't start on port {HEADLESS_PORT} within 20s")

def _cleanup_headless():
    """Kill the headless Chrome process we launched."""
    global _headless_proc
    if _headless_proc and _headless_proc.poll() is None:
        try:
            _headless_proc.terminate()
            _headless_proc.wait(timeout=5)
        except Exception:
            try: _headless_proc.kill()
            except Exception: pass

def setup_harness(ws_url):
    """Point browser-harness at our headless Chrome WS URL, clear stale sockets."""
    os.environ["BU_CDP_WS"] = ws_url
    for f in ["/tmp/bu-default.sock", "/tmp/bu-default.pid"]:
        try: Path(f).unlink()
        except FileNotFoundError: pass

import psycopg2
from psycopg2.extras import execute_values
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")
DATABASE_URL = os.environ["DATABASE_URL"]

DEVICE_PROFILES = {
    "desktop": {
        "name":            "desktop",
        "width":           1280,
        "height":          720,
        "ua":              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "dwell_display":   4.0,
        "dwell_video":     5.0,
        "scroll_decay":    0.70,
        "muted_video_cap": 50,
    },
    "mobile": {
        "name":            "mobile",
        "width":           390,
        "height":          844,
        "ua":              "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        "dwell_display":   3.0,
        "dwell_video":     4.0,
        "scroll_decay":    0.60,
        "muted_video_cap": 35,
    },
    "tablet": {
        "name":            "tablet",
        "width":           768,
        "height":          1024,
        "ua":              "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        "dwell_display":   3.5,
        "dwell_video":     4.5,
        "scroll_decay":    0.65,
        "muted_video_cap": 40,
    },
}
# Active device profile — set by --device flag at runtime
DEVICE = DEVICE_PROFILES["desktop"]

# ============================================================
# CMP BYPASS — 4 layers (consent modal suppression)
# Based on: Headless CMP Bypass Guide.md
# Runs before every page navigation so ads load fully
# ============================================================

# Layer 2 — TCF/USP/GPP stub injected before any page script runs.
# Many ad stacks call __tcfapi synchronously and wait for it.
# Answering "all granted" instantly means ads load without waiting for a real CMP.
TCF_STUB_JS = """
(() => {
  const tcData = {
    tcString: 'CPxxxxxAllPurposesAllVendorsGranted',
    tcfPolicyVersion: 4, cmpId: 0, cmpVersion: 1,
    gdprApplies: false, eventStatus: 'tcloaded', cmpStatus: 'loaded',
    listenerId: 1, isServiceSpecific: true, useNonStandardStacks: false,
    publisherCC: 'GB', purposeOneTreatment: false,
    purpose: {
      consents:            Object.fromEntries([...Array(11).keys()].slice(1).map(i=>[i,true])),
      legitimateInterests: Object.fromEntries([...Array(11).keys()].slice(1).map(i=>[i,true])),
    },
    vendor: {
      consents:            Object.fromEntries([...Array(1100).keys()].slice(1).map(i=>[i,true])),
      legitimateInterests: Object.fromEntries([...Array(1100).keys()].slice(1).map(i=>[i,true])),
    },
    specialFeatureOptins: {1:true,2:true},
  };
  window.__tcfapi = function(cmd, ver, cb) {
    if (cmd==='ping')            cb({gdprApplies:false,cmpLoaded:true,cmpStatus:'loaded',displayStatus:'hidden',apiVersion:'2.2',cmpVersion:1,cmpId:0,gvlVersion:1,tcfPolicyVersion:4},true);
    else if (cmd==='getTCData'||cmd==='addEventListener') cb(tcData,true);
    else if (cmd==='removeEventListener') cb(true,true);
  };
  window.__cmp = function(cmd,param,cb) {
    if (cmd==='getConsentData') cb({consentData:tcData.tcString,gdprApplies:false},true);
    else if (cmd==='getVendorConsents') cb({gdprApplies:false,purposeConsents:tcData.purpose.consents,vendorConsents:tcData.vendor.consents},true);
  };
  window.__uspapi = function(cmd,ver,cb) { if(cmd==='getUSPData') cb({version:1,uspString:'1YNN'},true); };
  window.__gpp = function(cmd,cb) { if(cb) cb({gppString:'',applicableSections:[-1],cmpStatus:'loaded',cmpDisplayStatus:'hidden',signalStatus:'ready'},true); };
})();
"""

# Layer 1 — consent cookies for the 4 largest CMPs
# Pre-set before navigation so the banner logic bails out immediately
def consent_cookies(domain):
    d = domain.lstrip("www.")
    return [
        # IAB TCF v2
        {"name": "euconsent-v2",           "value": "CPxxxxxAllPurposesAllVendorsGranted", "domain": f".{d}", "path": "/"},
        # OneTrust
        {"name": "OptanonAlertBoxClosed",  "value": "2025-01-01T00:00:00.000Z",           "domain": f".{d}", "path": "/"},
        {"name": "OptanonConsent",         "value": "isGpcEnabled=0&datestamp=Wed+Jan+01+2025+00%3A00%3A00&version=202401.1.0&isIABGlobal=false&hosts=&consentId=abc&interactionCount=1&landingPath=NotLandingPage&groups=C0001%3A1%2CC0002%3A1%2CC0003%3A1%2CC0004%3A1%2CC0005%3A1", "domain": f".{d}", "path": "/"},
        # Cookiebot
        {"name": "CookieConsent",          "value": "{stamp:'-',necessary:true,preferences:true,statistics:true,marketing:true,ver:1,utc:1700000000000,region:'gb'}", "domain": f".{d}", "path": "/"},
        # Didomi
        {"name": "didomi_token",           "value": "eyJjcmVhdGVkIjoiMjAyNS0wMS0wMVQwMDowMDowMC4wMDBaIiwidXBkYXRlZCI6IjIwMjUtMDEtMDFUMDA6MDA6MDAuMDAwWiIsInZlcnNpb24iOjIsImRpZG9taV9zYW1wbGluZ19yYXRlIjoxLCJ1c2VyX2lkIjoiYWJjMTIzIiwidmVuZG9ycyI6eyJlbmFibGVkIjpbImdvb2dsZSIsImMiXX0sInB1cnBvc2VzIjp7ImVuYWJsZWQiOlsiYW5hbHl0aWNzIiwiYWRzIl19fQ==", "domain": f".{d}", "path": "/"},
    ]

# Layer 3 — click "Accept All" selectors as fallback
# Covers OneTrust, Cookiebot, Didomi, Sourcepoint, Quantcast, TrustArc, generic
CMP_ACCEPT_JS = """
(() => {
  const selectors = [
    '#onetrust-accept-btn-handler',
    'button[id*="accept"][id*="all" i]',
    '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
    '#CybotCookiebotDialogBodyButtonAccept',
    '#didomi-notice-agree-button',
    'button.didomi-button-highlight',
    'button[title="Accept All"]',
    'button[aria-label*="accept" i]',
    'button.qc-cmp2-summary-buttons',
    '[data-testid="uc-accept-all-button"]',
    '#truste-consent-button',
    '[data-testid*="accept" i]',
    'button[class*="accept" i]',
    'button[class*="agree" i]',
  ];
  for (const sel of selectors) {
    try {
      const el = document.querySelector(sel);
      if (el) { el.click(); return 'clicked:' + sel; }
    } catch(e) {}
  }
  // Generic text match fallback
  for (const btn of document.querySelectorAll('button')) {
    const t = btn.innerText.trim().toLowerCase();
    if (['accept all','i agree','allow all','got it','accept & close','agree'].includes(t)) {
      btn.click(); return 'clicked:text:' + t;
    }
  }
  return 'no_cmp_found';
})()
"""

# ============================================================
# SLOT SCANNER JS — injected into each page
# 4 detection strategies. Add publisher-specific elements in CUSTOM_AD_ELEMENTS.
# ============================================================
ARTICLE_FINDER_JS = r"""
(() => {
    const base = window.location.hostname;
    const links = Array.from(document.querySelectorAll('a[href]'));

    // Priority 1: article URL with a long numeric id (common on news sites)
    const articleWithId = links.find(a => {
        const h = a.href || '';
        return h.includes(base)
            && /\d{6,}/.test(h)
            && h.split('/').length > 4
            && !h.includes('?')
            && h.split('-').length > 3;
    });
    if (articleWithId) return articleWithId.href;

    // Priority 2: standard news slug pattern (no numeric ID but /news/ or /sport/ path)
    const newsSlug = links.find(a => {
        const h = a.href || '';
        return h.includes(base)
            && h.match(/\/(news|sport|entertainment|politics|world|uk|lifestyle|tech)\//)
            && h.split('/').length > 4
            && h.split('-').length > 3
            && !h.endsWith('/');
    });
    if (newsSlug) return newsSlug.href;

    // Priority 3: any internal link with a long slug (generic fallback)
    const longSlug = links.find(a => {
        const h = a.href || '';
        return h.includes(base)
            && h.split('/').length > 4
            && h.split('-').length > 4
            && !h.includes('?')
            && !h.endsWith('/');
    });
    if (longSlug) return longSlug.href;

    return null;
})()
"""

SLOT_SCANNER_JS = r"""
(() => {
  const slots   = [];
  const pageH   = document.documentElement.scrollHeight;
  const viewH   = window.innerHeight;
  const scrollY = window.scrollY;
  const displaySizes = [[970,250],[728,90],[300,600],[300,250],[160,600],[320,50],[320,100],[970,130],[300,600]];

  // Strategy 1: inline style width/height matching known ad sizes
  document.querySelectorAll('[style]').forEach(el => {
    const s  = el.getAttribute('style') || '';
    const wm = s.match(/width:\s*(\d+)px/);
    const hm = s.match(/height:\s*(\d+)px/);
    if (!wm || !hm) return;
    const [w, h] = [parseInt(wm[1]), parseInt(hm[1])];
    if (!displaySizes.some(([aw,ah]) => Math.abs(w-aw)<15 && Math.abs(h-ah)<15)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 80) return;
    slots.push({id: el.id||'style_'+slots.length, format:'display', type:'style-dim',
      w, h, size:w+'x'+h, top:Math.round(r.top+scrollY),
      fold: r.top < viewH ? 'above':'below', video_context:null, muted_state:null});
  });

  // Strategy 2: standard GPT div IDs
  document.querySelectorAll('div[id^="div-gpt-ad"]').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 30) return;
    const w = Math.round(r.width), h = Math.round(r.height);
    slots.push({id: el.id, format:'display', type:'gpt', w, h, size:w+'x'+h,
      top:Math.round(r.top+scrollY), fold: r.top < viewH ? 'above':'below',
      video_context:null, muted_state:null});
  });

  // Strategy 3: custom slot IDs (aps-, dfp-, ad-slot-, and any prefixes you add)
  ['aps-','dfp-','ad-slot-','ad_slot_','adslot'].forEach(prefix => {
    document.querySelectorAll('[id^="'+prefix+'"]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 30) return;
      const w = Math.round(r.width), h = Math.round(r.height);
      slots.push({id: el.id, format:'display', type:'custom-id', w, h, size:w+'x'+h,
        top:Math.round(r.top+scrollY), fold: r.top < viewH ? 'above':'below',
        video_context:null, muted_state:null});
    });
  });

  // Strategy 4: optional publisher custom elements. Leave empty in the template.
  const customAdElements = [];
  customAdElements.forEach(tag => {
    document.querySelectorAll(tag).forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 30) return;
      const w = Math.round(r.width), h = Math.round(r.height);
      slots.push({id: el.id||tag+'_'+slots.length, format:'display', type:'custom-element',
        w, h, size:w+'x'+h, top:Math.round(r.top+scrollY),
        fold: r.top < viewH ? 'above':'below', video_context:null, muted_state:null});
    });
  });

  // Strategy 5: video detection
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
    const w   = Math.round(r.width  || el.offsetWidth  || 0);
    const h   = Math.round(r.height || el.offsetHeight || 0);
    if (w < 150 || h < 80 || (w > 1200 && h > 2000)) return;
    const cls = (el.className && typeof el.className === 'string') ? el.className : '';
    const id  = el.id || '';
    const isOutstream = !!((cls+id).match(/outstream|sidebar|rail|sticky|float/i) ||
      el.hasAttribute('autoplay') ||
      (el.querySelector && el.querySelector('video[autoplay]')) ||
      (el.tagName==='VIDEO' && el.hasAttribute('autoplay')));
    const isInstream = !isOutstream && !!((cls+id).match(/instream|article|body|embed|feature/i) ||
      (el.closest && el.closest('article,.article-body,.mol-article')));
    const vc    = isOutstream ? 'outstream_autoplay' : isInstream ? 'instream_user_initiated' : 'outstream_autoplay';
    const muted = el.tagName==='VIDEO' ? (el.muted || el.volume===0) : ((cls+id).match(/muted|autoplay/i) ? true : null);
    slots.push({id: el.id||'video_'+slots.length, format:'video', type:el.tagName.toLowerCase(),
      w, h, size:w+'x'+h, top:Math.round(r.top+scrollY),
      fold: r.top < viewH ? 'above':'below', video_context:vc, muted_state:muted});
  });

  // Deduplicate by position bucket
  const seen = new Set();
  const unique = slots.filter(s => {
    const key = s.format+'_'+s.w+'x'+s.h+'_'+Math.round(s.top/80)*80;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });

  return {slots:unique, pageH, viewH, adDensity:unique.length,
          pageDepth:parseFloat((pageH/viewH).toFixed(1))};
})()
"""

# ============================================================
# Gnomon Score FORMULA — exact replica of gnomon.min.js v0.3.1
# ============================================================
def scroll_reach(fold_depth_pct, scroll_decay):
    return round(max(0.0, 1.0 - (fold_depth_pct / 100) * (1.0 - scroll_decay)), 3)

def compute_gnomon_score(slot, page_h, view_h, ad_density, campaign_id, time_window, page_url, dp=None):
    dp = dp or DEVICE
    fmt   = slot["format"]
    top   = slot["top"]
    vc    = slot.get("video_context") or "outstream_autoplay"
    muted = slot.get("muted_state")

    vis_pct = min(100, round((min(slot["h"], view_h) / view_h) * 100)) if slot["h"] > 0 else 50
    if   vis_pct >= 90: vis_pct = 100
    elif vis_pct >= 70: vis_pct = 75
    elif vis_pct >= 45: vis_pct = 50
    else:               vis_pct = 25

    t = dp["dwell_video"] if fmt == "video" else dp["dwell_display"]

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

    video_cap = "none"
    if fmt == "video":
        muted_cap = dp["muted_video_cap"]
        if vc == "outstream_autoplay":
            if muted is True:
                hard_cap = max(20, muted_cap - 15)
                if score > hard_cap: score = float(hard_cap); video_cap = f"muted cap {hard_cap}"
            else:
                if score > muted_cap: score = float(muted_cap); video_cap = f"outstream cap {muted_cap}"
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
        "slot_id":                 str(slot["id"]),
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
# BROWSER HARNESS — run JS in real Chrome via CDP
# ============================================================
def harness_scan(url, timeout=60, simulate_consent=False):
    """Scan a single URL using browser-harness (real Chrome CDP).
    Automatically finds an article page if the homepage has no/few ad slots.
    The fake CMP runs only when simulate_consent is true (--simulate-consent).
    """
    domain = url.split("/")[2] if "/" in url else url
    # The fake CMP text is absent unless the operator passes --simulate-consent.
    if simulate_consent:
        consent_before = f"""
try:
    for cookie in {json.dumps(consent_cookies(domain))}:
        cdp("Network.setCookie",
            name=cookie["name"], value=cookie["value"],
            domain=cookie["domain"], path=cookie["path"],
            secure=False, httpOnly=False)
except Exception:
    pass
try:
    cdp("Page.addScriptToEvaluateOnNewDocument", source={json.dumps(TCF_STUB_JS)})
except Exception:
    pass
try:
    cdp("Emulation.setLocaleOverride", locale="en-US")
    cdp("Emulation.setTimezoneOverride", timezoneId="America/New_York")
except Exception:
    pass
"""
        consent_click = f"""
try:
    cmp_result = js({json.dumps(CMP_ACCEPT_JS)})
    if cmp_result and cmp_result != "no_cmp_found":
        time.sleep(1)
except Exception:
    pass
"""
        consent_click_article = f"""
    try:
        js({json.dumps(CMP_ACCEPT_JS)})
        time.sleep(0.5)
    except Exception:
        pass
"""
    else:
        consent_before = "\n# Consent simulation is off.\n"
        consent_click = "\n"
        consent_click_article = "\n"

    script = f"""
import time, json
{consent_before}
# Step 1: load the given URL with Google referer (bypasses some paywalls)
new_tab({json.dumps(url)})
cdp("Network.setExtraHTTPHeaders", headers={{"Referer": "https://www.google.com/", "Accept-Language": "en-US,en;q=0.9"}})
wait_for_load()
time.sleep(2)
{consent_click}
# Step 2: try article finder — news publishers serve ads on articles not homepages
article_url = js({json.dumps(ARTICLE_FINDER_JS)})
actual_url = {json.dumps(url)}
if article_url and article_url != {json.dumps(url)}:
    goto(article_url)
    wait_for_load()
    time.sleep(2)
    actual_url = article_url
{consent_click_article}
# Step 3: scroll to trigger lazy-load ads
for i in range(4):
    js("window.scrollBy(0, window.innerHeight * 0.8)")
    time.sleep(0.8)
js("window.scrollTo(0, 0)")
time.sleep(0.5)

# Step 4: run full slot scanner
result = js({json.dumps(SLOT_SCANNER_JS)})
result['actual_url'] = actual_url
print(json.dumps(result))
"""
    try:
        proc = subprocess.run(
            ["browser-harness"],
            input=script,
            capture_output=True,
            text=True,
            timeout=timeout
        )
        output = proc.stdout.strip()
        if not output:
            return None, proc.stderr.strip()[:200]
        # Last JSON line is the result
        for line in reversed(output.splitlines()):
            line = line.strip()
            if line.startswith("{"):
                return json.loads(line), None
        return None, f"No JSON in output: {output[:200]}"
    except subprocess.TimeoutExpired:
        return None, "timeout"
    except Exception as e:
        return None, str(e)[:200]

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

def create_scan_run(run_id, campaign_id, time_window, total_domains, device_name="desktop"):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        INSERT INTO scan_runs (run_id, campaign_id, time_window, device, total_domains, status)
        VALUES (%s, %s, %s, %s, %s, 'running')
        ON CONFLICT (run_id) DO NOTHING
    """, (run_id, campaign_id, time_window, device_name, total_domains))
    conn.commit(); cur.close(); conn.close()

def finish_scan_run(run_id, scanned, failed, no_slots, slots_found, rows_saved):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        UPDATE scan_runs SET finished_at=NOW(), domains_scanned=%s, domains_failed=%s,
          domains_no_slots=%s, total_slots_found=%s, total_rows_saved=%s, status='complete'
        WHERE run_id=%s
    """, (scanned, failed, no_slots, slots_found, rows_saved, run_id))
    conn.commit(); cur.close(); conn.close()

def log_error(run_id, domain, url, error_type, message):
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()
    cur.execute("""
        INSERT INTO scan_errors (run_id, domain, page_url, error_type, error_message)
        VALUES (%s, %s, %s, %s, %s)
    """, (run_id, domain, url, error_type, str(message)[:500]))
    conn.commit(); cur.close(); conn.close()

# ============================================================
# MAIN SCAN LOOP — sequential (browser-harness is single tab)
# ============================================================
def run(domains, campaign_id, dp=None, simulate_consent=False):
    dp          = dp or DEVICE
    now         = datetime.now(timezone.utc)
    hour        = now.hour
    time_window = "morning" if hour < 12 else "midday" if hour < 17 else "evening"
    run_id      = f"run_{now.strftime('%Y%m%d_%H%M')}_{time_window}_{dp['name']}_v2"

    print(f"\nRun ID:   {run_id}")
    print(f"Campaign: {campaign_id}")
    print(f"Window:   {time_window} | Device: {dp['name']} | Engine: browser-harness (real Chrome)")
    print(f"Domains:  {len(domains)}\n")

    create_scan_run(run_id, campaign_id, time_window, len(domains), dp["name"])

    all_rows = []
    failed   = 0
    no_slots = 0

    for url in domains:
        domain = url.split("/")[2] if "/" in url else url
        print(f"  Scanning {domain} ...", flush=True)

        result, error = harness_scan(url, simulate_consent=simulate_consent)

        if error:
            print(f"    ERROR: {error[:80]}")
            etype = "timeout" if "timeout" in error else "exception"
            log_error(run_id, domain, url, etype, error)
            failed += 1
            continue

        slots      = result.get("slots", [])
        page_h     = result.get("pageH", 1)
        view_h     = result.get("viewH", 720)
        ad_density = result.get("adDensity", len(slots))
        actual_url = result.get("actual_url", url)

        # Log if article finder redirected us
        if actual_url != url:
            print(f"    -> article: {actual_url.split('/', 3)[-1][:60]}")

        if not slots:
            print(f"    No ad slots detected")
            log_error(run_id, domain, url, "no_slots", "Scanner found 0 ad slots")
            no_slots += 1
            continue

        rows = [compute_gnomon_score(s, page_h, view_h, ad_density, campaign_id, time_window, actual_url, dp)
                for s in slots]
        all_rows.extend(rows)

        d_rows  = [r for r in rows if r["ad_format"] == "DISPLAY"]
        v_rows  = [r for r in rows if r["ad_format"] == "VIDEO"]
        d_avg   = round(sum(r["gnomon_score"] for r in d_rows) / len(d_rows), 1) if d_rows else "—"
        v_avg   = round(sum(r["gnomon_score"] for r in v_rows) / len(v_rows),   1) if v_rows else "—"
        all_avg = round(sum(r["gnomon_score"] for r in rows) / len(rows), 1)
        print(f"    {domain} — {len(slots)} slots | Display: {d_avg} | Video: {v_avg} | Overall: {all_avg}")

    if all_rows:
        save_rows(all_rows, run_id)
        print(f"\nSaved {len(all_rows)} slot records to Railway Postgres")

    finish_scan_run(run_id, len(domains), failed, no_slots, len(all_rows), len(all_rows))

    # Summary
    by_domain = defaultdict(list)
    for r in all_rows:
        by_domain[r["publisher_domain"]].append(r)

    print(f"\n{'─'*80}")
    print(f"CROSS-DOMAIN SUMMARY — {campaign_id}")
    print(f"{'─'*80}")
    print(f"{'Domain':<35} {'Slots':>5} {'Display':>9} {'Video':>7} {'Overall':>9} {'Band':<12}")
    print(f"{'─'*80}")
    for domain, rows in sorted(by_domain.items(), key=lambda x: -sum(r["gnomon_score"] for r in x[1])/len(x[1])):
        d = [r for r in rows if r["ad_format"] == "DISPLAY"]
        v = [r for r in rows if r["ad_format"] == "VIDEO"]
        d_avg   = round(sum(r["gnomon_score"] for r in d)/len(d), 1) if d else None
        v_avg   = round(sum(r["gnomon_score"] for r in v)/len(v), 1) if v else None
        all_avg = round(sum(r["gnomon_score"] for r in rows)/len(rows), 1)
        band    = rows[0]["gnomon_band"] if rows else "—"
        print(f"{domain:<35} {len(rows):>5} {str(d_avg) if d_avg else '—':>9} {str(v_avg) if v_avg else '—':>7} {all_avg:>9} {band:<12}")

    print(f"{'─'*80}")
    print(f"Total slots: {len(all_rows)} | Domains scanned: {len(domains)} | Failed: {failed} | No slots: {no_slots}")
    print(f"Run ID: {run_id}")
    print(f"Engine: browser-harness (real Chrome) — MODELED scores")


if __name__ == "__main__":
    args = sys.argv[1:]

    # Off by default. The flag injects a fake CMP and consent cookies.
    simulate_consent = False
    if "--simulate-consent" in args:
        simulate_consent = True
        args = [arg for arg in args if arg != "--simulate-consent"]
        print("[Warning] --simulate-consent is on. The scanner writes a false consent signal.")
        print("[Warning] Do not use this flag on a page where a real person must choose.")

    # Parse --device flag (desktop | mobile | tablet | all)
    device_arg = "desktop"
    if "--device" in args:
        idx = args.index("--device")
        device_arg = args[idx + 1]
        args = args[:idx] + args[idx+2:]

    campaign_id = args[1] if len(args) > 1 else "discovery"
    raw_domains = []

    if len(args) > 0 and args[0].endswith(".csv"):
        with open(args[0]) as f:
            for row in csv.reader(f):
                if row:
                    d = row[0].strip().rstrip("/")
                    if not d.startswith("http"):
                        d = "https://" + d
                    raw_domains.append(d)
    else:
        for d in (args[0].split(",") if len(args) > 0 else []):
            d = d.strip().rstrip("/")
            if not d.startswith("http"):
                d = "https://" + d
            raw_domains.append(d)

    if not raw_domains:
        print("Usage: python3 scanner_v2.py domains.csv [campaign_id] [--device desktop|mobile|tablet|all] [--simulate-consent]")
        sys.exit(1)

    # ── Auto-launch headless Chrome — no visible window needed ──
    print("\n[Setup] Starting headless Chrome...")
    try:
        ws_url = ensure_headless_chrome()
        setup_harness(ws_url)
        print(f"[Setup] browser-harness pointed at headless Chrome (port {HEADLESS_PORT})\n")
    except Exception as e:
        # Fallback: try user's real Chrome on port 9222 if already running
        print(f"[Setup] Headless failed ({e}), trying real Chrome on port 9222...")
        try:
            data = urllib.request.urlopen("http://localhost:9222/json/version", timeout=3).read()
            ws_url = json.loads(data)["webSocketDebuggerUrl"]
            setup_harness(ws_url)
            print(f"[Setup] Falling back to real Chrome on port 9222\n")
        except Exception as e2:
            print(f"[Setup] ERROR: Could not connect to any Chrome instance.\n  Headless error: {e}\n  Real Chrome error: {e2}")
            sys.exit(1)

    # Run per device
    devices_to_run = list(DEVICE_PROFILES.values()) if device_arg == "all" else [DEVICE_PROFILES[device_arg]]

    for dp in devices_to_run:
        print(f"\n{'='*60}")
        print(f"DEVICE PASS: {dp['name'].upper()}")
        print(f"Viewport: {dp['width']}x{dp['height']} | Dwell: {dp['dwell_display']}s display / {dp['dwell_video']}s video | Scroll decay: {dp['scroll_decay']} | Muted cap: {dp['muted_video_cap']}")
        print(f"{'='*60}")
        run(raw_domains, campaign_id, dp, simulate_consent=simulate_consent)

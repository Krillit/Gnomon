/**
 * Gnomon attention measurement snippet v0.4.0
 *
 * PURPOSE: Measures ad attention using browser APIs and sends data to an endpoint.
 * This script captures viewport visibility, tab state, window focus, and calculates
 * a composite Gnomon Score from 0-100.
 *
 * Product name: Gnomon. The 0-100 figure is the Gnomon Score.
 * Score weights and band limits default to config/scoring.defaults.json.
 * Override them with window.GNOMON_CONFIG.scoring. The tag stays
 * self-contained, so the same defaults are copied into defaultConfig.scoring.
 * DESIGN PRINCIPLES:
 * - Zero external dependencies
 * - Never throws errors or breaks the ad
 * - No cookies, localStorage, or sessionStorage
 * - Fully self-contained and async
 * - Graceful degradation if APIs unsupported
 */

(function() {
  'use strict';

  // ============================================================================
  // CONFIGURATION
  // ============================================================================

  /**
   * WHY: We read config from a global object so the snippet can be deployed
   * without modification. The publisher/ad server sets these values before
   * loading the snippet.
   */
  const defaultConfig = {
    // Replace with your Worker host. See .env.example.
    beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon',
    campaignId: 'camp_unknown',
    placementId: 'plc_unknown',
    creativeId: 'crv_unknown',
    adContainerSelector: '#ad-container', // CSS selector for the ad element
    adFormat: 'display', // 'display' or 'video'
    adSize: 'unknown',   // e.g. '300x250', '728x90' — also readable via 'sz' URL param
    visibilityThreshold: 0.75, // Gnomon Premium: 75% visible
    minDurationDisplay: 2, // Gnomon Premium: 2 seconds for display
    minDurationVideo: 3, // Gnomon Premium: 3 seconds for video
    heartbeatInterval: 30000, // Send fallback beacon every 30 seconds
    debug: false, // Set true to enable console logging
    // tcf: wait for TCF v2.2 purposes 1 and 7 (or gdprApplies === false).
    // custom: wait for GNOMON_CONFIG.consent().
    // off: start at once. Only for deployers outside GDPR/PECR.
    consentMode: 'tcf',
    consentTimeoutMs: 3000, // After this, do not assume consent. A later signal can still start.
    // path: origin + path. full: whole address, 200 chars. none: empty.
    // Same rule as pageUrl() in src/consent-rules.js.
    pageUrlMode: 'path',
    // Kept in sync with config/scoring.defaults.json. Forks change that file
    // and this object together, or override scoring on GNOMON_CONFIG.
    scoring: {
      weights: { time: 0.40, visibility: 0.25, active: 0.20, session: 0.10, premium: 0.05 },
      bands: { premium: 80, high: 60, moderate: 30, low: 10 },
      floors: { notMrc: 0, mrcNotPremiumCap: 40 },
      timeCurveSeconds: 5,
      visibilityScore: { lowCutoff: 50, midCutoff: 75, atLow: 30, atMid: 60, atHigh: 100 },
      sessionScores: { one: 100, two: 70, many: 40 },
    },
  };

  /**
   * WHY: Reads config values from the snippet's own <script src> URL parameters.
   * This enables a compact single-tag deployment for DV360 and similar platforms
   * where a separate config block isn't practical.
   *
   * URL param → config key mapping:
   *   cid → campaignId    pid → placementId    rid → creativeId
   *   sz  → adSize        fmt → adFormat       sel → adContainerSelector
   *   ep  → beaconEndpoint   dbg → debug (1/0)
   *   cm  → consentMode   pum → pageUrlMode    cto → consentTimeoutMs
   *
   * Example tag: <script src="...snippet?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250" async></script>
   */
  function readScriptUrlParams() {
    try {
      var current = document.currentScript;
      var scripts = current ? [current] : document.querySelectorAll('script[src*="gnomon"]');
      if (!scripts.length) return {};
      var src = scripts[scripts.length - 1].src || '';
      var qStart = src.indexOf('?');
      if (qStart === -1) return {};
      var q = src.substring(qStart + 1).split('#')[0];
      var keyMap = { cid: 'campaignId', pid: 'placementId', rid: 'creativeId',
                     sz: 'adSize', fmt: 'adFormat', sel: 'adContainerSelector',
                     ep: 'beaconEndpoint', cm: 'consentMode', pum: 'pageUrlMode' };
      var result = {};
      q.split('&').forEach(function(pair) {
        var kv = pair.split('=');
        var k = kv[0], v = kv.slice(1).join('=');
        if (!k || !v) return;
        if (keyMap[k]) result[keyMap[k]] = decodeURIComponent(v);
        if (k === 'dbg') result.debug = (v === '1');
        if (k === 'cto') {
          var ms = parseInt(v, 10);
          if (!isNaN(ms)) result.consentTimeoutMs = ms;
        }
      });
      return result;
    } catch (e) {
      return {};
    }
  }

  // Merge order: defaults, then URL params, then GNOMON_CONFIG.
  // scoring is merged one level down so a fork can override weights
  // without replacing the rest of the scoring object.
  const gnomonConfig = window.GNOMON_CONFIG || {};
  const config = Object.assign({}, defaultConfig, readScriptUrlParams(), gnomonConfig);
  config.scoring = {
    weights: Object.assign({}, defaultConfig.scoring.weights, (gnomonConfig.scoring || {}).weights),
    bands: Object.assign({}, defaultConfig.scoring.bands, (gnomonConfig.scoring || {}).bands),
    floors: Object.assign({}, defaultConfig.scoring.floors, (gnomonConfig.scoring || {}).floors),
    visibilityScore: Object.assign({}, defaultConfig.scoring.visibilityScore, (gnomonConfig.scoring || {}).visibilityScore),
    sessionScores: Object.assign({}, defaultConfig.scoring.sessionScores, (gnomonConfig.scoring || {}).sessionScores),
    timeCurveSeconds: (gnomonConfig.scoring || {}).timeCurveSeconds || defaultConfig.scoring.timeCurveSeconds,
  };

  /**
   * WHY: Helper function for debug logging that only runs when config.debug is true.
   * This prevents console spam in production.
   */
  function log(...args) {
    if (config.debug) {
      console.log('[Gnomon]', ...args);
    }
  }

  /**
   * WHY: When debug mode is on, expose internal state to a global object
   * so the test page's debug panel can display live values.
   *
   * This only runs in debug mode - production deployments won't expose state.
   */
  function updateDebugState() {
    if (config.debug && typeof window.GNOMON_DEBUG_STATE !== 'undefined') {
      const viewability = evaluateViewability();
      const gnomonScore = calculateAttentionScore(viewability);
      const band = getAttentionBand(gnomonScore);
      const avgVisibility = state.visibilitySamples > 0
        ? Math.round(state.visibilitySum / state.visibilitySamples)
        : 0;

      window.GNOMON_DEBUG_STATE = {
        visibility: state.currentVisibility,
        maxVisibility: state.maxVisibility,
        avgVisibility: avgVisibility,
        sessions: state.visibilitySessions,
        tabActive: state.tabActive,
        windowFocused: state.windowFocused,
        timeInView: state.totalTimeInView,
        peakContinuous: state.peakContinuousView,
        viewableMRC: viewability.viewable_mrc,
        viewablePremium: viewability.viewable_gnomon_premium,
        viewableGroupM: viewability.viewable_groupm,
        score: gnomonScore,
        band: band,
      };
    }
  }

  // ============================================================================
  // STATE TRACKING
  // ============================================================================

  /**
   * WHY: We maintain all tracking state in a single object to make it easy
   * to understand what's being measured at any point.
   */
  const state = {
    // Unique impression ID generated once per page load
    impressionId: 'gnm_' + Math.random().toString(36).substr(2, 12),

    // Timestamps (ISO 8601 format)
    timestampServed: new Date().toISOString(),
    timestampFirstView: null,
    timestampLastView: null,

    // Viewport visibility tracking
    currentVisibility: 0, // Current % visible (0-100)
    maxVisibility: 0, // Peak visibility ever achieved
    visibilitySum: 0, // Sum of all visibility samples (for average calc)
    visibilitySamples: 0, // Number of samples taken
    visibilitySessions: 0, // Number of times ad entered/exited viewport
    isCurrentlyVisible: false, // Is ad visible right now?

    // Tab and window state
    tabActive: true, // Is browser tab active (not backgrounded)?
    windowFocused: true, // Does browser window have focus?
    tabHiddenDuration: 0, // Total time tab was hidden (seconds)
    tabHiddenStart: null, // When tab was last hidden

    // Time-in-view calculation
    // WHY: Time only accumulates when ALL three conditions are true:
    // 1. Ad is ≥ threshold visible, 2. Tab is active, 3. Window has focus
    totalTimeInView: 0, // Total accumulated time-in-view (seconds)
    peakContinuousView: 0, // Longest single unbroken period (seconds)
    currentContinuousView: 0, // Current unbroken period being tracked
    lastTickTime: null, // Timestamp of last measurement tick

    // Browser and environment
    browserSupport: true, // Are all required APIs supported?
    adLoadType: 'eager', // 'eager', 'lazy', or 'dynamic'
    observerAttached: false, // Has IntersectionObserver been attached?

    // Consent / TCF
    consentStatus: 'no_cmp', // TCF consent state
    cmpDetected: false,
    measurementStarted: false, // True only after the consent gate allows tracking

    // Beacon tracking
    beaconSent: false, // Has final beacon been sent?
    heartbeatTimer: null, // Reference to heartbeat interval

    // Impression delivery and measurement flags
    // WHY: Industry-standard distinction (Lumen, DoubleVerify, IAS all report these):
    // deliveredImpression = tag fired (always 1). measuredImpression = browser APIs
    // allowed viewability to be measured (0 if IntersectionObserver/PageVisibility missing).
    deliveredImpression: 1,       // Always 1 — records that this impression was served
    measuredImpression: 0,        // Set to 1 in checkBrowserSupport() if APIs are available

    // Time from script load to first time ad entered the viewport
    scriptLoadTime: Date.now(),   // Epoch ms when snippet initialised
    timeToFirstViewSec: null,     // Seconds from load to first in-view (null if never viewed)
  };

  // ============================================================================
  // BROWSER API SUPPORT DETECTION
  // ============================================================================

  /**
   * WHY: Not all browsers support all APIs. We check upfront and set
   * browserSupport to false if critical APIs are missing. The snippet will
   * still run but flag the data as unreliable.
   */
  function checkBrowserSupport() {
    const hasIntersectionObserver = 'IntersectionObserver' in window;
    const hasPageVisibility = 'hidden' in document;
    const hasSendBeacon = 'sendBeacon' in navigator;

    if (!hasIntersectionObserver) {
      log('IntersectionObserver not supported');
    }
    if (!hasPageVisibility) {
      log('Page Visibility API not supported');
    }
    if (!hasSendBeacon) {
      log('navigator.sendBeacon not supported, will use fetch fallback');
    }

    // We can work without sendBeacon (fetch fallback), but need the other two
    state.browserSupport = hasIntersectionObserver && hasPageVisibility;

    // measuredImpression: 1 if we can actually measure viewability, 0 if not.
    // This is the denominator for "measurement rate" in reporting dashboards.
    state.measuredImpression = state.browserSupport ? 1 : 0;

    return state.browserSupport;
  }

  // ============================================================================
  // INTERSECTION OBSERVER - Viewport Visibility Tracking
  // ============================================================================

  /**
   * WHY: IntersectionObserver is the standard API for detecting when an element
   * enters/exits the viewport and what percentage is visible. It's much more
   * efficient than polling with getBoundingClientRect().
   *
   * The callback fires whenever the visibility crosses one of our thresholds.
   */
  function setupIntersectionObserver(adElement) {
    if (!('IntersectionObserver' in window)) {
      log('Cannot setup IntersectionObserver - not supported');
      return;
    }

    /**
     * WHY: Thresholds tell the observer when to fire callbacks.
     * [0, 0.25, 0.5, 0.75, 1.0] means we get notified when visibility
     * crosses 0%, 25%, 50%, 75%, and 100%.
     */
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const visibilityPct = Math.round(entry.intersectionRatio * 100);

          // Update current visibility
          state.currentVisibility = visibilityPct;

          // Track maximum visibility achieved
          if (visibilityPct > state.maxVisibility) {
            state.maxVisibility = visibilityPct;
          }

          // Track visibility for average calculation
          state.visibilitySum += visibilityPct;
          state.visibilitySamples++;

          // Detect entry/exit events
          const wasVisible = state.isCurrentlyVisible;
          const isNowVisible = visibilityPct >= (config.visibilityThreshold * 100);

          if (!wasVisible && isNowVisible) {
            // Ad just entered view
            state.visibilitySessions++;
            if (!state.timestampFirstView) {
              state.timestampFirstView = new Date().toISOString();
              // Capture latency from script load to first viewable moment
              state.timeToFirstViewSec = parseFloat(((Date.now() - state.scriptLoadTime) / 1000).toFixed(1));
            }
            log(`Ad entered view (${visibilityPct}% visible) - session #${state.visibilitySessions}`);
          } else if (wasVisible && !isNowVisible) {
            // Ad just exited view
            state.timestampLastView = new Date().toISOString();
            log(`Ad exited view (${visibilityPct}% visible)`);
          }

          state.isCurrentlyVisible = isNowVisible;

          // Start the measurement ticker if not already running
          if (!state.lastTickTime && isNowVisible) {
            startMeasurementTicker();
          }

          // Update debug state for live panel
          updateDebugState();
        });
      },
      {
        // WHY: These thresholds determine when the callback fires
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0],
        // WHY: rootMargin extends the viewport slightly to detect ads approaching
        rootMargin: '0px'
      }
    );

    observer.observe(adElement);
    state.observerAttached = true;
    log('IntersectionObserver attached to ad element');
  }

  // ============================================================================
  // TIME-IN-VIEW MEASUREMENT TICKER
  // ============================================================================

  /**
   * WHY: We use a ticker (interval) to accumulate time-in-view. The ticker only
   * runs when the ad is visible, and only accumulates when ALL conditions are met:
   * - Ad is ≥ threshold visible
   * - Tab is active
   * - Window has focus
   *
   * WHY 250ms: Provides 4 samples per second, good balance of accuracy and performance.
   */
  function startMeasurementTicker() {
    if (state.lastTickTime) {
      return; // Already running
    }

    state.lastTickTime = Date.now();

    const tickerInterval = setInterval(() => {
      const now = Date.now();
      const elapsed = (now - state.lastTickTime) / 1000; // Convert to seconds
      state.lastTickTime = now;

      // WHY: Only accumulate time when all conditions are true
      const shouldAccumulate =
        state.isCurrentlyVisible &&
        state.tabActive &&
        state.windowFocused;

      if (shouldAccumulate) {
        state.totalTimeInView += elapsed;
        state.currentContinuousView += elapsed;

        // Track the longest continuous viewing period
        if (state.currentContinuousView > state.peakContinuousView) {
          state.peakContinuousView = state.currentContinuousView;
        }

        log(`Time-in-view: ${state.totalTimeInView.toFixed(1)}s (continuous: ${state.currentContinuousView.toFixed(1)}s)`);
      } else {
        // Reset continuous view counter when conditions not met
        state.currentContinuousView = 0;
      }

      // Update debug state for live panel
      updateDebugState();

      // Stop ticker if ad is no longer visible
      if (!state.isCurrentlyVisible) {
        clearInterval(tickerInterval);
        state.lastTickTime = null;
        log('Measurement ticker stopped (ad not visible)');
      }
    }, 250); // Tick every 250ms
  }

  // ============================================================================
  // PAGE VISIBILITY API - Tab Active State
  // ============================================================================

  /**
   * WHY: Users often switch tabs or minimize the browser. When the tab is hidden,
   * they can't see the ad, so we stop accumulating time-in-view.
   *
   * The Page Visibility API gives us 'visibilitychange' events when this happens.
   */
  function setupPageVisibility() {
    if (!('hidden' in document)) {
      log('Page Visibility API not supported');
      return;
    }

    document.addEventListener('visibilitychange', () => {
      const isHidden = document.hidden;
      state.tabActive = !isHidden;

      if (isHidden) {
        // Tab was just hidden - record the time
        state.tabHiddenStart = Date.now();
        log('Tab hidden');
      } else {
        // Tab became visible again - calculate hidden duration
        if (state.tabHiddenStart) {
          const hiddenDuration = (Date.now() - state.tabHiddenStart) / 1000;
          state.tabHiddenDuration += hiddenDuration;
          state.tabHiddenStart = null;
          log(`Tab visible again (was hidden for ${hiddenDuration.toFixed(1)}s)`);
        }
      }

      // Update debug state for live panel
      updateDebugState();
    });

    log('Page Visibility listener attached');
  }

  // ============================================================================
  // WINDOW FOCUS/BLUR - Window Focus State
  // ============================================================================

  /**
   * WHY: Even if the tab is active, the browser window might not have focus
   * (user clicked into another app). We need to track this separately.
   *
   * Focus/blur events fire on the window object.
   */
  function setupWindowFocus() {
    window.addEventListener('focus', () => {
      state.windowFocused = true;
      log('Window focused');
      updateDebugState();
    });

    window.addEventListener('blur', () => {
      state.windowFocused = false;
      log('Window blurred');
      updateDebugState();
    });

    log('Window focus/blur listeners attached');
  }

  // ============================================================================
  // VIEWABILITY STANDARDS EVALUATION
  // ============================================================================

  /**
   * WHY: Different buyers use different viewability standards. We evaluate
   * against all three simultaneously so we can report against any standard.
   *
   * - MRC Baseline: ≥50% visible for ≥1s (display) or ≥2s (video)
   * - Gnomon Premium: ≥75% visible for ≥2s (display) or ≥3s (video)
   * - GroupM: 100% visible (any duration)
   */
  function evaluateViewability() {
    const isVideo = config.adFormat === 'video';

    // MRC Baseline
    const mrcThreshold = 0.5; // 50%
    const mrcDuration = isVideo ? 2 : 1; // 2s video, 1s display
    const viewableMRC =
      state.maxVisibility >= (mrcThreshold * 100) &&
      state.peakContinuousView >= mrcDuration;

    // Gnomon Premium
    const gnomonThreshold = 0.75; // 75%
    const gnomonDuration = isVideo ? 3 : 2; // 3s video, 2s display
    const viewableGnomonPremium =
      state.maxVisibility >= (gnomonThreshold * 100) &&
      state.peakContinuousView >= gnomonDuration;

    // GroupM
    const viewableGroupM = state.maxVisibility === 100;

    return {
      viewable_mrc: viewableMRC,
      viewable_gnomon_premium: viewableGnomonPremium,
      viewable_groupm: viewableGroupM,
    };
  }

  // ============================================================================
  // GNOMON SCORE CALCULATION
  // ============================================================================

  /**
   * WHY: The Gnomon Score is a composite 0-100 score combining multiple signals.
   * This makes it easy for clients to understand attention at a glance.
   *
   * FORMULA (from brief):
   * - Time score (40%): 0-15s mapped to 0-100 with diminishing returns
   * - Visibility score (25%): <50% = 0, 50% = 30, 75% = 60, 100% = 100
   * - Active score (20%): Tab active AND window focused = 100, else 0
   * - Session score (10%): 1 session = 100, 2 = 70, 3+ = 40
   * - Premium bonus (5%): Met Gnomon Premium = 100, else 0
   *
   * FLOOR RULES:
   * - If not viewable by MRC, Gnomon Score = 0
   * - If MRC but not Gnomon Premium, cap the Gnomon Score at 40
   */
  function calculateAttentionScore(viewability) {
    // Time score: diminishing returns curve
    // WHY: 0-15 seconds mapped to 0-100. Beyond 15s gives minimal additional value.
    // Formula: (1 - e^(-t/5)) * 100
    const scoring = config.scoring;
    const timeScore = Math.min(100, (1 - Math.exp(-state.totalTimeInView / scoring.timeCurveSeconds)) * 100);

    // Visibility score: scaled based on average visibility
    // WHY: Higher visibility = better score, but non-linear
    const avgVisibility = state.visibilitySamples > 0
      ? state.visibilitySum / state.visibilitySamples
      : 0;
    const visibilityPoints = scoring.visibilityScore;
    let visibilityScore = 0;
    if (avgVisibility < visibilityPoints.lowCutoff) {
      visibilityScore = 0;
    } else if (avgVisibility < visibilityPoints.midCutoff) {
      const span = visibilityPoints.midCutoff - visibilityPoints.lowCutoff;
      visibilityScore = visibilityPoints.atLow + ((avgVisibility - visibilityPoints.lowCutoff) / span) * (visibilityPoints.atMid - visibilityPoints.atLow);
    } else {
      const span = 100 - visibilityPoints.midCutoff;
      visibilityScore = visibilityPoints.atMid + ((avgVisibility - visibilityPoints.midCutoff) / span) * (visibilityPoints.atHigh - visibilityPoints.atMid);
    }

    // Active score: binary check
    // WHY: If tab was hidden or window blurred, user couldn't see the ad
    const activeScore = (state.tabActive && state.windowFocused) ? 100 : 0;

    // Session score: fewer sessions = better (user didn't scroll past and back)
    // WHY: 1 session = sustained view, 2-3 = some scrolling, 4+ = scattered
    let sessionScore = scoring.sessionScores.many;
    if (state.visibilitySessions === 1) {
      sessionScore = scoring.sessionScores.one;
    } else if (state.visibilitySessions === 2) {
      sessionScore = scoring.sessionScores.two;
    }

    // Premium bonus: met the Gnomon Premium standard
    const premiumBonus = viewability.viewable_gnomon_premium ? 100 : 0;

    // Weighted composite score
    const weights = scoring.weights;
    let gnomonScore =
      (timeScore * weights.time) +
      (visibilityScore * weights.visibility) +
      (activeScore * weights.active) +
      (sessionScore * weights.session) +
      (premiumBonus * weights.premium);

    // Floor rules come from config so a fork can change the cap
    // without editing the formula.
    if (!viewability.viewable_mrc) {
      gnomonScore = scoring.floors.notMrc;
    } else if (!viewability.viewable_gnomon_premium) {
      gnomonScore = Math.min(gnomonScore, scoring.floors.mrcNotPremiumCap);
    }

    return Math.round(gnomonScore);
  }

  // ============================================================================
  // ATTENTION BAND CLASSIFICATION
  // ============================================================================

  /**
   * WHY: Bands make the score easier to interpret. "High attention" is more
   * intuitive than "Gnomon Score 67".
   */
  function getAttentionBand(gnomonScore) {
    const bands = config.scoring.bands;
    if (gnomonScore >= bands.premium) return 'premium';
    if (gnomonScore >= bands.high) return 'high';
    if (gnomonScore >= bands.moderate) return 'moderate';
    if (gnomonScore >= bands.low) return 'low';
    return 'negligible';
  }

  // ============================================================================
  // DEVICE TYPE DETECTION
  // ============================================================================

  /**
   * WHY: Attention patterns differ by device. We detect from user agent.
   * This is a simple heuristic - not perfect but good enough for reporting.
   */
  function getDeviceType() {
    const ua = navigator.userAgent || '';
    if (/tablet|ipad|playbook|silk/i.test(ua)) {
      return 'tablet';
    }
    if (/mobile|iphone|ipod|android|blackberry|opera mini|windows phone/i.test(ua)) {
      return 'mobile';
    }
    return 'desktop';
  }

  // ============================================================================
  // TCF / CONSENT MANAGEMENT PLATFORM (CMP) CHECK
  // ============================================================================

  /**
   * WHY: The tag must not observe the page or send a beacon until consent.
   * After consent, the same observers, ticker, heartbeat, and score run as before.
   * A late consent starts the clock at that moment. Time before consent is not counted.
   * The timeout does not mean "no". If the CMP later reports consent, measurement starts.
   */
  function selectedConsentMode() {
    const mode = String(config.consentMode || 'tcf').toLowerCase();
    if (mode === 'custom' || mode === 'off' || mode === 'tcf') return mode;
    return 'tcf';
  }

  function selectedPageUrlMode() {
    const mode = String(config.pageUrlMode || 'path').toLowerCase();
    if (mode === 'full' || mode === 'none' || mode === 'path') return mode;
    return 'path';
  }

  // Keep in sync with pageUrl() in src/consent-rules.js.
  function storedPageUrl() {
    try {
      const mode = selectedPageUrlMode();
      const loc = window.location;
      if (mode === 'none') return '';
      if (mode === 'full') return String(loc.href || '').substring(0, 200);
      const origin = loc.origin || '';
      const path = loc.pathname || '/';
      return (origin + path).substring(0, 200);
    } catch (e) {
      return '';
    }
  }

  function beginMeasurement() {
    if (state.measurementStarted) return;
    state.measurementStarted = true;
    // Late consent: served time and time-to-first-view start now, not at page load.
    state.timestampServed = new Date().toISOString();
    state.scriptLoadTime = Date.now();
    state.timestampFirstView = null;
    state.timeToFirstViewSec = null;

    if (!checkBrowserSupport()) {
      log('Browser does not support required APIs - tracking limited');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', findAndObserveAdContainer);
    } else {
      findAndObserveAdContainer();
    }
  }

  // Purpose 1 is store/access. Purpose 7 is measure ad performance.
  // A banner that is still open (cmpuishown) is not a decision.
  function tcfSignalAllows(tcData) {
    if (!tcData) return false;
    if (tcData.eventStatus === 'cmpuishown') return false;
    if (tcData.gdprApplies === false) return true;
    const consents = tcData.purpose && tcData.purpose.consents;
    if (!consents || consents[1] !== true || consents[7] !== true) return false;
    const status = tcData.eventStatus;
    if (status && status !== 'tcloaded' && status !== 'useractioncomplete') return false;
    return true;
  }

  function waitForTcfConsent() {
    let timeoutMs = Number(config.consentTimeoutMs);
    if (!isFinite(timeoutMs) || timeoutMs < 0) timeoutMs = 3000;
    let listening = false;

    function onTcData(tcData, success) {
      if (!success || !tcData) return;
      if (tcfSignalAllows(tcData)) {
        state.consentStatus = tcData.gdprApplies === false ? 'not_required' : 'granted';
        log('TCF consent allows measurement: ' + state.consentStatus);
        beginMeasurement();
        return;
      }
      if (tcData.eventStatus === 'useractioncomplete') {
        state.consentStatus = 'denied';
        log('TCF consent was not given for purposes 1 and 7. Measurement did not start.');
      }
    }

    function attach() {
      if (listening || state.measurementStarted) return;
      if (typeof window.__tcfapi !== 'function') return;
      listening = true;
      state.cmpDetected = true;
      try {
        window.__tcfapi('addEventListener', 2, onTcData);
      } catch (e) {
        log('TCF listener error. Measurement did not start.', e);
      }
    }

    attach();
    const poll = setInterval(() => {
      attach();
      if (listening) clearInterval(poll);
    }, 100);

    setTimeout(() => {
      clearInterval(poll);
      if (!state.measurementStarted) {
        log('Consent timeout. Measurement did not start. A later consent signal can still start it.');
      }
    }, timeoutMs);
  }

  function waitForCustomConsent() {
    const consentFn = config.consent;
    if (typeof consentFn !== 'function') {
      log('consentMode is custom but GNOMON_CONFIG.consent is not a function. Measurement did not start.');
      return;
    }
    try {
      const result = consentFn();
      const allow = (ok) => {
        if (ok) {
          state.consentStatus = 'granted';
          state.cmpDetected = true;
          beginMeasurement();
        } else {
          state.consentStatus = 'denied';
          log('Custom consent denied. Measurement did not start.');
        }
      };
      if (result && typeof result.then === 'function') {
        result.then(allow, () => {
          state.consentStatus = 'denied';
          log('Custom consent failed. Measurement did not start.');
        });
        return;
      }
      allow(result);
    } catch (e) {
      log('Custom consent error. Measurement did not start.', e);
    }
  }

  function resolveConsent() {
    const mode = selectedConsentMode();
    if (mode === 'off') {
      state.consentStatus = 'not_required';
      log('consentMode is off. Measurement starts at once. The deployer is responsible for this choice.');
      beginMeasurement();
      return;
    }
    if (mode === 'custom') {
      waitForCustomConsent();
      return;
    }
    waitForTcfConsent();
  }

  // ============================================================================
  // DATA PAYLOAD CONSTRUCTION
  // ============================================================================

  /**
   * WHY: This builds the final JSON payload that gets sent to the beacon endpoint.
   * All the tracked signals are packaged into a structured format.
   */
  function buildPayload(beaconType = 'final') {
    const viewability = evaluateViewability();
    const gnomonScore = calculateAttentionScore(viewability);
    const attentionBand = getAttentionBand(gnomonScore);
    const avgVisibility = state.visibilitySamples > 0
      ? Math.round(state.visibilitySum / state.visibilitySamples)
      : 0;

    return {
      // Identifiers
      impression_id: state.impressionId,
      campaign_id: config.campaignId,
      placement_id: config.placementId,
      creative_id: config.creativeId,

      // Context
      publisher_domain: window.location.hostname,
      device_type: getDeviceType(),
      page_url: storedPageUrl(),

      // Timestamps
      timestamp_served: state.timestampServed,
      timestamp_first_view: state.timestampFirstView,
      timestamp_last_view: state.timestampLastView,

      // Time-in-view metrics
      total_time_in_view_sec: parseFloat(state.totalTimeInView.toFixed(1)),
      peak_continuous_view_sec: parseFloat(state.peakContinuousView.toFixed(1)),

      // Visibility metrics
      max_visibility_pct: state.maxVisibility,
      avg_visibility_pct: avgVisibility,
      visibility_sessions: state.visibilitySessions,

      // Tab and window state
      tab_active: state.tabActive,
      tab_hidden_duration_sec: parseFloat(state.tabHiddenDuration.toFixed(1)),
      window_focused: state.windowFocused,

      // Viewability standards
      viewable_mrc: viewability.viewable_mrc,
      viewable_gnomon_premium: viewability.viewable_gnomon_premium,
      viewable_groupm: viewability.viewable_groupm,

      // Attention score
      attention_score: gnomonScore,
      attention_band: attentionBand,

      // Attentive Seconds — primary time-based outcome metric (v0.4.0)
      // Same value as total_time_in_view_sec, surfaced as the headline number.
      // Aligns with Xpln.ai / Lumen "attentive seconds" standard.
      // APT (Attention Per Thousand) = avg attentive_seconds * 1000
      attentive_seconds: parseFloat(state.totalTimeInView.toFixed(2)),

      // Technical metadata
      ad_load_type: state.adLoadType,
      beacon_type: beaconType,
      browser_support: state.browserSupport,
      consent_status: state.consentStatus,
      snippet_version: '0.4.0',

      // Impression delivery and measurement flags
      // delivered_impression: always 1 — confirms the tag fired for this impression.
      // measured_impression: 1 if viewability APIs were available, 0 if browser lacked support.
      // These two together give the measurement rate: measured / delivered.
      delivered_impression: state.deliveredImpression,
      measured_impression: state.measuredImpression,

      // Ad creative size (e.g. '300x250', '728x90') — passed via config or sz= URL param
      ad_size: config.adSize,

      // Time in seconds from snippet initialisation to the first moment the ad was in view.
      // null if the ad was never scrolled into view during this session.
      time_to_first_view_sec: state.timeToFirstViewSec,
    };
  }

  // ============================================================================
  // BEACON TRANSMISSION
  // ============================================================================

  /**
   * WHY: navigator.sendBeacon() is designed for sending data during page unload.
   * Unlike fetch(), it's guaranteed to send even if the page is being closed.
   *
   * If sendBeacon isn't available, we fall back to fetch with keepalive flag.
   */
  function sendBeacon(beaconType = 'final') {
    if (state.beaconSent && beaconType === 'final') {
      log('Final beacon already sent, skipping');
      return;
    }

    const payload = buildPayload(beaconType);
    const payloadJSON = JSON.stringify(payload);

    log(`Sending ${beaconType} beacon:`, payload);

    try {
      if ('sendBeacon' in navigator) {
        // Use sendBeacon (preferred)
        // WHY: Use text/plain to avoid CORS preflight (JSON is still valid)
        const blob = new Blob([payloadJSON], { type: 'text/plain' });
        const sent = navigator.sendBeacon(config.beaconEndpoint, blob);

        if (sent) {
          log('Beacon sent successfully via sendBeacon');
        } else {
          log('Beacon failed to send via sendBeacon');
        }
      } else {
        // Fallback to fetch with keepalive
        fetch(config.beaconEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadJSON,
          keepalive: true, // Ensures request completes even if page closes
        }).then(() => {
          log('Beacon sent successfully via fetch');
        }).catch((err) => {
          log('Beacon failed to send via fetch:', err);
        });
      }

      if (beaconType === 'final') {
        state.beaconSent = true;
      }
    } catch (e) {
      log('Error sending beacon:', e);
    }
  }

  // ============================================================================
  // HEARTBEAT BEACON
  // ============================================================================

  /**
   * WHY: Page unload events (beforeunload, pagehide) don't always fire reliably,
   * especially on mobile. A heartbeat beacon every 30 seconds ensures we capture
   * data even if the final beacon fails.
   *
   * Each heartbeat is a new row. attentive_seconds is the running total, not
   * the seconds since the last beacon. delivered_impression is 1 on every row.
   * Impression counts use one row per impression_id (see impressions_v).
   * Do not sum attentive_seconds across the heartbeat rows.
   */
  function startHeartbeat() {
    if (state.heartbeatTimer) {
      return; // Already running
    }

    state.heartbeatTimer = setInterval(() => {
      if (state.totalTimeInView > 0) {
        log('Sending heartbeat beacon');
        sendBeacon('heartbeat');
      }
    }, config.heartbeatInterval);

    log('Heartbeat beacon started (interval: ' + (config.heartbeatInterval / 1000) + 's)');
  }

  // ============================================================================
  // PAGE UNLOAD HANDLING
  // ============================================================================

  /**
   * WHY: When the user navigates away, we send the final beacon with all data.
   * We listen to multiple unload events because different browsers behave differently.
   *
   * - beforeunload: Fires before page unloads (desktop)
   * - pagehide: More reliable on mobile Safari
   * - visibilitychange + hidden: Backup for iOS
   */
  function setupUnloadHandlers() {
    const finalBeacon = () => {
      sendBeacon('final');

      // Stop heartbeat
      if (state.heartbeatTimer) {
        clearInterval(state.heartbeatTimer);
      }
    };

    window.addEventListener('beforeunload', finalBeacon);
    window.addEventListener('pagehide', finalBeacon);

    // Backup for iOS: treat visibility hidden as potential exit
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !state.beaconSent) {
        log('Page hidden - sending final beacon as precaution');
        finalBeacon();
      }
    });

    log('Unload handlers attached');
  }

  // ============================================================================
  // AD CONTAINER DETECTION
  // ============================================================================

  /**
   * WHY: When no adContainerSelector is configured (e.g. deploying across many
   * publishers), we auto-detect the container using a three-step chain so Ad Ops
   * never need to know each publisher's div ID.
   *
   * Step 1 — iframe check: If the snippet is running inside an ad iframe (Path B /
   * creative wrapping), document.body IS the ad. No selector needed.
   *
   * Step 2 — script tag parent: If the <script> tag was placed inside the ad
   * container div by Ad Ops (Path A), its parentElement is the container. Works
   * across every publisher without knowing the div ID in advance.
   *
   * Step 3 — common GPT patterns: Most publishers use Google Publisher Tags which
   * produce predictable div ID prefixes. If exactly one match is found, use it.
   */
  function autoDetectAdContainer() {
    // Step 1: Inside an iframe → body is the ad
    if (window !== window.top) {
      log('Running inside iframe — using document.body as ad container');
      return document.body;
    }

    // Step 2: Script tag parent → works when Ad Ops places tag inside the ad div
    try {
      const scriptTag = document.currentScript || document.querySelector('script[src*="gnomon"]');
      if (scriptTag) {
        const parent = scriptTag.parentElement;
        const invalidParents = [document.documentElement, document.head, document.body, null];
        if (parent && !invalidParents.includes(parent)) {
          log('Auto-detected container via script tag parent:', parent.id || parent.className || parent.tagName);
          return parent;
        }
      }
    } catch (e) {}

    // Step 3: Common GPT / ad server div patterns
    const adPatterns = [
      'div[id^="div-gpt-ad-"]',
      'div[data-google-query-id]',
      'div[id*="dfp-ad"]',
      'div[id*="ad-slot"]',
      'div[id*="ad_slot"]',
    ];
    for (var i = 0; i < adPatterns.length; i++) {
      var matches = document.querySelectorAll(adPatterns[i]);
      if (matches.length === 1) {
        log('Auto-detected container via pattern "' + adPatterns[i] + '":', matches[0].id);
        return matches[0];
      }
    }

    log('Auto-detection found no container');
    return null;
  }

  /**
   * WHY: The ad might not exist in the DOM when the snippet loads (lazy loading).
   * We use MutationObserver to watch for it appearing, or check immediately if
   * the DOM is already ready.
   *
   * If no adContainerSelector was explicitly provided in GNOMON_CONFIG,
   * auto-detection runs first so the same tag works across all publishers.
   */
  function findAndObserveAdContainer() {
    // Determine whether the caller explicitly configured a selector
    var explicitConfig = window.GNOMON_CONFIG || {};
    var userProvidedSelector = explicitConfig.adContainerSelector;

    // 1. Try the explicitly configured selector first
    if (userProvidedSelector) {
      var adElement = document.querySelector(config.adContainerSelector);
      if (adElement) {
        log('Ad container found via selector:', config.adContainerSelector);
        state.adLoadType = document.readyState === 'complete' ? 'eager' : 'dynamic';
        initializeTracking(adElement);
        return true;
      }
      log('Configured selector not found, falling back to auto-detection:', config.adContainerSelector);
    }

    // 2. Auto-detect
    var autoElement = autoDetectAdContainer();
    if (autoElement) {
      state.adLoadType = document.readyState === 'complete' ? 'eager' : 'dynamic';
      initializeTracking(autoElement);
      return true;
    }

    // 3. Neither worked — watch for the element to appear (lazy-loaded ads)
    log('Ad container not found, setting up MutationObserver');

    if (!('MutationObserver' in window)) {
      log('MutationObserver not supported - cannot wait for ad container');
      return false;
    }

    var observer = new MutationObserver(function() {
      var el = userProvidedSelector
        ? document.querySelector(config.adContainerSelector)
        : autoDetectAdContainer();
      if (el) {
        log('Ad container appeared');
        state.adLoadType = 'lazy';
        observer.disconnect();
        initializeTracking(el);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    log('MutationObserver watching for ad container');

    // Safety timeout: stop watching after 30 seconds
    setTimeout(function() {
      observer.disconnect();
      log('MutationObserver timeout - ad container never appeared');
    }, 30000);

    return false;
  }

  // ============================================================================
  // INITIALIZATION
  // ============================================================================

  /**
   * WHY: This is called once we've found the ad element. It sets up all
   * the tracking mechanisms.
   */
  function initializeTracking(adElement) {
    log('Initializing attention tracking');

    // Setup all listeners and observers
    setupIntersectionObserver(adElement);
    setupPageVisibility();
    setupWindowFocus();
    setupUnloadHandlers();
    startHeartbeat();

    log('Attention tracking initialized successfully');
  }

  // ============================================================================
  // MAIN ENTRY POINT
  // ============================================================================

  /**
   * WHY: Wrap everything in a try-catch to ensure errors never break the ad.
   * If anything fails, we log it (if debug is on) and gracefully exit.
   */
  function init() {
    try {
      log('Gnomon snippet v0.4.0 starting...');
      log('Config:', config);

      // Observers and beacons start only after resolveConsent() allows them.
      resolveConsent();

    } catch (e) {
      // CRITICAL: Never let errors break the page
      if (config.debug) {
        console.error('[Gnomon] Fatal error:', e);
      }
    }
  }

  // Start the snippet
  init();

})();

// ============================================================
// GNOMON MEASUREMENT — CONFIGURATION EXAMPLE
// ============================================================
// This file documents all available configuration options.
// Set these values BEFORE loading the attention snippet.
//
// USAGE:
// 1. Copy these settings into your page's <head> section
// 2. Modify values for your specific campaign/placement
// 3. Load the attention snippet after setting this config
//
// Example:
//   <script>
//     window.GNOMON_CONFIG = { ... };
//   </script>
//   <script src="gnomon.js"></script>
// ============================================================

window.GNOMON_CONFIG = {

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REQUIRED: BEACON ENDPOINT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // URL where attention data will be sent via navigator.sendBeacon()
  // This should point to your Cloudflare Worker or data collection endpoint
  beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon',

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REQUIRED: CAMPAIGN IDENTIFIERS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // These IDs link the attention data to your campaign in reporting
  // Set these dynamically based on the campaign being served
  campaignId: 'camp_example_q1_2026',
  placementId: 'plc_example_news_728x90',
  creativeId: 'crv_static_brand_message_v1',

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REQUIRED: AD CONTAINER SELECTOR
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CSS selector that identifies the ad element on the publisher's page
  // The snippet will attach an IntersectionObserver to THIS element
  //
  // Examples:
  //   '#ad-container'              — Standard ID
  //   '.ad-slot-leaderboard'       — Class name
  //   '[data-ad-unit="top"]'       — Data attribute
  //   'iframe[id^="google_ads"]'   — Google Ad Manager iframe
  //
  // IMPORTANT: If the ad is rendered in an iframe, you need to either:
  //   1. Select the iframe element itself, OR
  //   2. Inject the snippet inside the iframe
  adContainerSelector: '#ad-container',

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // AD FORMAT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 'display' or 'video'
  // This affects which duration thresholds are used for viewability
  //
  // Display ads: MRC = 50%/1s, Gnomon Premium = 75%/2s
  // Video ads:   MRC = 50%/2s, Gnomon Premium = 75%/3s
  adFormat: 'display',

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // GNOMON PREMIUM VIEWABILITY THRESHOLDS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // These define the "Gnomon Premium" standard (higher than MRC baseline)
  // Only time above these thresholds counts at full weight in the Gnomon Score
  //
  // visibilityThreshold: What % of the ad must be in viewport (0.0 - 1.0)
  //   0.75 = 75% visible (Gnomon Premium default)
  //   0.50 = 50% visible (MRC baseline)
  //   1.00 = 100% visible (GroupM standard)
  //
  // minDurationDisplay/Video: How many continuous seconds required
  //   Display: 2s (Gnomon Premium), 1s (MRC)
  //   Video:   3s (Gnomon Premium), 2s (MRC)
  visibilityThreshold: 0.75,
  minDurationDisplay: 2,
  minDurationVideo: 3,

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HEARTBEAT BEACON
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // A fallback beacon sent every N milliseconds while the page is open
  // WHY: Page unload events (beforeunload, pagehide) don't always fire,
  // especially on mobile. The heartbeat ensures we capture data even if
  // the user force-closes the browser or the page crashes.
  //
  // Default: 30000ms = 30 seconds
  // Set to 0 to disable heartbeat (not recommended)
  heartbeatInterval: 30000,

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // DEBUG MODE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // When true: Logs all tracking events and payloads to browser console
  // When false: Silent operation (production mode)
  //
  // IMPORTANT: Always set to false in production to avoid console spam
  // and prevent leaking tracking details to users viewing the page source
  debug: true,

};



// ============================================================
// ALTERNATIVE: DATA ATTRIBUTES ON AD CONTAINER
// ============================================================
// Instead of setting a global config object, you can also
// specify config via data attributes on the ad container itself:
//
// <div id="ad-container"
//   data-gnomon-campaign="camp_example_q1_2026"
//   data-gnomon-placement="plc_example_news"
//   data-gnomon-creative="crv_static_brand_message_v1"
//   data-gnomon-format="display">
//   <!-- Ad creative renders here -->
// </div>
//
// NOTE: The snippet reads window.GNOMON_CONFIG.
// Data attribute reading is not implemented.
// ============================================================


// ============================================================
// CONFIGURATION NOTES
// ============================================================
//
// 1. DEFAULTS:
//    If you don't set a config value, the snippet uses these defaults:
//    - beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon'
//    - campaignId / placementId / creativeId: 'unknown'
//    - adContainerSelector: '#ad-container'
//    - adFormat: 'display'
//    - visibilityThreshold: 0.75
//    - minDurationDisplay: 2, minDurationVideo: 3
//    - heartbeatInterval: 30000
//    - debug: false
//
// 2. TESTING LOCALLY:
//    To test the snippet without sending real beacons, set debug: true
//    and open the browser console. You'll see all tracking events logged.
//    The beacon payload will be logged when the page unloads or heartbeat fires.
//
// 3. PERFORMANCE:
//    The snippet is designed to be lightweight (<5KB) and non-blocking.
//    All tracking uses efficient browser APIs (IntersectionObserver,
//    Page Visibility API) that don't poll or cause layout thrashing.
//
// 4. PRIVACY:
//    The snippet does NOT use cookies, localStorage, sessionStorage,
//    or any on-device storage. All data is ephemeral and lives only
//    for the duration of the page session. No PII is collected.
//
// 5. BROWSER SUPPORT:
//    - IntersectionObserver: Chrome 51+, Firefox 55+, Safari 12.1+
//    - Page Visibility API: Chrome 33+, Firefox 18+, Safari 7+
//    - sendBeacon: Chrome 39+, Firefox 31+, Safari 11.1+
//    Coverage: ~95% of global traffic (as of 2025)
//
//    If a browser doesn't support these APIs, the snippet sets
//    browser_support: false in the payload but still attempts to
//    capture what data it can.
//
// ============================================================

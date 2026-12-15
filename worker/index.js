/**
 * Gnomon - Cloudflare Worker
 *
 * PURPOSE: Receives beacon POST requests from the attention snippet and
 * inserts the data as a row in Supabase (PostgreSQL).
 *
 * FLOW:
 * 1. Browser sends beacon via navigator.sendBeacon() → POST /beacon
 * 2. Worker receives request and parses JSON payload
 * 3. Worker validates required fields
 * 4. Worker POSTs the row to Supabase REST API
 * 5. Worker returns 204 No Content (sendBeacon can't read responses)
 *
 * TECH STACK:
 * - Cloudflare Workers (serverless, edge-deployed)
 * - Supabase (PostgreSQL via PostgREST REST API)
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * WHY: These are set as environment variables in wrangler.toml and secrets.
 * Secrets (credentials) are set via `wrangler secret put` command.
 */

// 1x1 transparent GIF — used by the /pixel endpoint for platforms that only accept image URLs
// (exchange nurl, Beeswax burl/nurl, DV360 impression pixels, etc.)
const PIXEL_GIF = new Uint8Array([
  71,73,70,56,57,97,1,0,1,0,128,0,0,0,0,0,255,255,255,33,249,4,0,0,0,0,0,
  44,0,0,0,0,1,0,1,0,0,2,2,68,1,0,59
]);

// Minified snippet served at GET /snippet — v0.4.0
// To rebuild: npx terser src/gnomon.js -o dist/gnomon.min.js -c -m
// Then paste the result into SNIPPET_JS below.
const SNIPPET_JS = "!function(){\"use strict\";const e={beaconEndpoint:\"https://YOUR_SUBDOMAIN.workers.dev/beacon\",campaignId:\"camp_unknown\",placementId:\"plc_unknown\",creativeId:\"crv_unknown\",adContainerSelector:\"#ad-container\",adFormat:\"display\",adSize:\"unknown\",visibilityThreshold:.75,minDurationDisplay:2,minDurationVideo:3,heartbeatInterval:3e4,debug:!1,scoring:{weights:{time:.4,visibility:.25,active:.2,session:.1,premium:.05},bands:{premium:80,high:60,moderate:30,low:10},floors:{notMrc:0,mrcNotPremiumCap:40},timeCurveSeconds:5,visibilityScore:{lowCutoff:50,midCutoff:75,atLow:30,atMid:60,atHigh:100},sessionScores:{one:100,two:70,many:40}}};const i=window.GNOMON_CONFIG||{},t=Object.assign({},e,function(){try{var e=document.currentScript,i=e?[e]:document.querySelectorAll('script[src*=\"gnomon\"]');if(!i.length)return{};var t=i[i.length-1].src||\"\",n=t.indexOf(\"?\");if(-1===n)return{};var o=t.substring(n+1).split(\"#\")[0],s={cid:\"campaignId\",pid:\"placementId\",rid:\"creativeId\",sz:\"adSize\",fmt:\"adFormat\",sel:\"adContainerSelector\",ep:\"beaconEndpoint\"},a={};return o.split(\"&\").forEach(function(e){var i=e.split(\"=\"),t=i[0],n=i.slice(1).join(\"=\");t&&n&&(s[t]&&(a[s[t]]=decodeURIComponent(n)),\"dbg\"===t&&(a.debug=\"1\"===n))}),a}catch(e){return{}}}(),i);function n(...e){t.debug&&console.log(\"[Gnomon]\",...e)}function o(){if(t.debug&&void 0!==window.GNOMON_DEBUG_STATE){const e=r(),i=c(e),t=d(i),n=s.visibilitySamples>0?Math.round(s.visibilitySum/s.visibilitySamples):0;window.GNOMON_DEBUG_STATE={visibility:s.currentVisibility,maxVisibility:s.maxVisibility,avgVisibility:n,sessions:s.visibilitySessions,tabActive:s.tabActive,windowFocused:s.windowFocused,timeInView:s.totalTimeInView,peakContinuous:s.peakContinuousView,viewableMRC:e.viewable_mrc,viewablePremium:e.viewable_gnomon_premium,viewableGroupM:e.viewable_groupm,score:i,band:t}}}t.scoring={weights:Object.assign({},e.scoring.weights,(i.scoring||{}).weights),bands:Object.assign({},e.scoring.bands,(i.scoring||{}).bands),floors:Object.assign({},e.scoring.floors,(i.scoring||{}).floors),visibilityScore:Object.assign({},e.scoring.visibilityScore,(i.scoring||{}).visibilityScore),sessionScores:Object.assign({},e.scoring.sessionScores,(i.scoring||{}).sessionScores),timeCurveSeconds:(i.scoring||{}).timeCurveSeconds||e.scoring.timeCurveSeconds};const s={impressionId:\"gnm_\"+Math.random().toString(36).substr(2,12),timestampServed:(new Date).toISOString(),timestampFirstView:null,timestampLastView:null,currentVisibility:0,maxVisibility:0,visibilitySum:0,visibilitySamples:0,visibilitySessions:0,isCurrentlyVisible:!1,tabActive:!0,windowFocused:!0,tabHiddenDuration:0,tabHiddenStart:null,totalTimeInView:0,peakContinuousView:0,currentContinuousView:0,lastTickTime:null,browserSupport:!0,adLoadType:\"eager\",observerAttached:!1,consentStatus:\"no_cmp\",cmpDetected:!1,beaconSent:!1,heartbeatTimer:null,deliveredImpression:1,measuredImpression:0,scriptLoadTime:Date.now(),timeToFirstViewSec:null};function a(e){if(!(\"IntersectionObserver\"in window))return void n(\"Cannot setup IntersectionObserver - not supported\");new IntersectionObserver(e=>{e.forEach(e=>{const i=Math.round(100*e.intersectionRatio);s.currentVisibility=i,i>s.maxVisibility&&(s.maxVisibility=i),s.visibilitySum+=i,s.visibilitySamples++;const a=s.isCurrentlyVisible,r=i>=100*t.visibilityThreshold;!a&&r?(s.visibilitySessions++,s.timestampFirstView||(s.timestampFirstView=(new Date).toISOString(),s.timeToFirstViewSec=parseFloat(((Date.now()-s.scriptLoadTime)/1e3).toFixed(1))),n(`Ad entered view (${i}% visible) - session #${s.visibilitySessions}`)):a&&!r&&(s.timestampLastView=(new Date).toISOString(),n(`Ad exited view (${i}% visible)`)),s.isCurrentlyVisible=r,!s.lastTickTime&&r&&function(){if(s.lastTickTime)return;s.lastTickTime=Date.now();const e=setInterval(()=>{const i=Date.now(),t=(i-s.lastTickTime)/1e3;s.lastTickTime=i;s.isCurrentlyVisible&&s.tabActive&&s.windowFocused?(s.totalTimeInView+=t,s.currentContinuousView+=t,s.currentContinuousView>s.peakContinuousView&&(s.peakContinuousView=s.currentContinuousView),n(`Time-in-view: ${s.totalTimeInView.toFixed(1)}s (continuous: ${s.currentContinuousView.toFixed(1)}s)`)):s.currentContinuousView=0,o(),s.isCurrentlyVisible||(clearInterval(e),s.lastTickTime=null,n(\"Measurement ticker stopped (ad not visible)\"))},250)}(),o()})},{threshold:[0,.1,.25,.5,.75,.9,1],rootMargin:\"0px\"}).observe(e),s.observerAttached=!0,n(\"IntersectionObserver attached to ad element\")}function r(){const e=\"video\"===t.adFormat,i=e?2:1,n=e?3:2;return{viewable_mrc:s.maxVisibility>=50&&s.peakContinuousView>=i,viewable_gnomon_premium:s.maxVisibility>=75&&s.peakContinuousView>=n,viewable_groupm:100===s.maxVisibility}}function c(e){const i=t.scoring,n=Math.min(100,100*(1-Math.exp(-s.totalTimeInView/i.timeCurveSeconds))),o=s.visibilitySamples>0?s.visibilitySum/s.visibilitySamples:0,a=i.visibilityScore;let r=0;if(o<a.lowCutoff)r=0;else if(o<a.midCutoff){const e=a.midCutoff-a.lowCutoff;r=a.atLow+(o-a.lowCutoff)/e*(a.atMid-a.atLow)}else{const e=100-a.midCutoff;r=a.atMid+(o-a.midCutoff)/e*(a.atHigh-a.atMid)}const c=s.tabActive&&s.windowFocused?100:0;let d=i.sessionScores.many;1===s.visibilitySessions?d=i.sessionScores.one:2===s.visibilitySessions&&(d=i.sessionScores.two);const u=e.viewable_gnomon_premium?100:0,l=i.weights;let m=n*l.time+r*l.visibility+c*l.active+d*l.session+u*l.premium;return e.viewable_mrc?e.viewable_gnomon_premium||(m=Math.min(m,i.floors.mrcNotPremiumCap)):m=i.floors.notMrc,Math.round(m)}function d(e){const i=t.scoring.bands;return e>=i.premium?\"premium\":e>=i.high?\"high\":e>=i.moderate?\"moderate\":e>=i.low?\"low\":\"negligible\"}function u(){const e=navigator.userAgent||\"\";return/tablet|ipad|playbook|silk/i.test(e)?\"tablet\":/mobile|iphone|ipod|android|blackberry|opera mini|windows phone/i.test(e)?\"mobile\":\"desktop\"}function l(e=\"final\"){if(s.beaconSent&&\"final\"===e)return void n(\"Final beacon already sent, skipping\");const i=function(e=\"final\"){const i=r(),n=c(i),o=d(n),a=s.visibilitySamples>0?Math.round(s.visibilitySum/s.visibilitySamples):0;return{impression_id:s.impressionId,campaign_id:t.campaignId,placement_id:t.placementId,creative_id:t.creativeId,publisher_domain:window.location.hostname,device_type:u(),page_url:window.location.href.substring(0,200),timestamp_served:s.timestampServed,timestamp_first_view:s.timestampFirstView,timestamp_last_view:s.timestampLastView,total_time_in_view_sec:parseFloat(s.totalTimeInView.toFixed(1)),peak_continuous_view_sec:parseFloat(s.peakContinuousView.toFixed(1)),max_visibility_pct:s.maxVisibility,avg_visibility_pct:a,visibility_sessions:s.visibilitySessions,tab_active:s.tabActive,tab_hidden_duration_sec:parseFloat(s.tabHiddenDuration.toFixed(1)),window_focused:s.windowFocused,viewable_mrc:i.viewable_mrc,viewable_gnomon_premium:i.viewable_gnomon_premium,viewable_groupm:i.viewable_groupm,attention_score:n,attention_band:o,attentive_seconds:parseFloat(s.totalTimeInView.toFixed(2)),ad_load_type:s.adLoadType,beacon_type:e,browser_support:s.browserSupport,consent_status:s.consentStatus,snippet_version:\"0.4.0\",delivered_impression:s.deliveredImpression,measured_impression:s.measuredImpression,ad_size:t.adSize,time_to_first_view_sec:s.timeToFirstViewSec}}(e),o=JSON.stringify(i);n(`Sending ${e} beacon:`,i);try{if(\"sendBeacon\"in navigator){const e=new Blob([o],{type:\"text/plain\"});n(navigator.sendBeacon(t.beaconEndpoint,e)?\"Beacon sent successfully via sendBeacon\":\"Beacon failed to send via sendBeacon\")}else fetch(t.beaconEndpoint,{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:o,keepalive:!0}).then(()=>{n(\"Beacon sent successfully via fetch\")}).catch(e=>{n(\"Beacon failed to send via fetch:\",e)});\"final\"===e&&(s.beaconSent=!0)}catch(e){n(\"Error sending beacon:\",e)}}function m(){if(window!==window.top)return n(\"Running inside iframe — using document.body as ad container\"),document.body;try{const e=document.currentScript||document.querySelector('script[src*=\"gnomon\"]');if(e){const i=e.parentElement,t=[document.documentElement,document.head,document.body,null];if(i&&!t.includes(i))return n(\"Auto-detected container via script tag parent:\",i.id||i.className||i.tagName),i}}catch(e){}const e=['div[id^=\"div-gpt-ad-\"]',\"div[data-google-query-id]\",'div[id*=\"dfp-ad\"]','div[id*=\"ad-slot\"]','div[id*=\"ad_slot\"]'];for(var i=0;i<e.length;i++){var t=document.querySelectorAll(e[i]);if(1===t.length)return n('Auto-detected container via pattern \"'+e[i]+'\":',t[0].id),t[0]}return n(\"Auto-detection found no container\"),null}function b(){var e=(window.GNOMON_CONFIG||{}).adContainerSelector;if(e){var i=document.querySelector(t.adContainerSelector);if(i)return n(\"Ad container found via selector:\",t.adContainerSelector),s.adLoadType=\"complete\"===document.readyState?\"eager\":\"dynamic\",p(i),!0;n(\"Configured selector not found, falling back to auto-detection:\",t.adContainerSelector)}var o=m();if(o)return s.adLoadType=\"complete\"===document.readyState?\"eager\":\"dynamic\",p(o),!0;if(n(\"Ad container not found, setting up MutationObserver\"),!(\"MutationObserver\"in window))return n(\"MutationObserver not supported - cannot wait for ad container\"),!1;var a=new MutationObserver(function(){var i=e?document.querySelector(t.adContainerSelector):m();i&&(n(\"Ad container appeared\"),s.adLoadType=\"lazy\",a.disconnect(),p(i))});return a.observe(document.body,{childList:!0,subtree:!0}),n(\"MutationObserver watching for ad container\"),setTimeout(function(){a.disconnect(),n(\"MutationObserver timeout - ad container never appeared\")},3e4),!1}function p(e){n(\"Initializing attention tracking\"),a(e),\"hidden\"in document?(document.addEventListener(\"visibilitychange\",()=>{const e=document.hidden;if(s.tabActive=!e,e)s.tabHiddenStart=Date.now(),n(\"Tab hidden\");else if(s.tabHiddenStart){const e=(Date.now()-s.tabHiddenStart)/1e3;s.tabHiddenDuration+=e,s.tabHiddenStart=null,n(`Tab visible again (was hidden for ${e.toFixed(1)}s)`)}o()}),n(\"Page Visibility listener attached\")):n(\"Page Visibility API not supported\"),window.addEventListener(\"focus\",()=>{s.windowFocused=!0,n(\"Window focused\"),o()}),window.addEventListener(\"blur\",()=>{s.windowFocused=!1,n(\"Window blurred\"),o()}),n(\"Window focus/blur listeners attached\"),function(){const e=()=>{l(\"final\"),s.heartbeatTimer&&clearInterval(s.heartbeatTimer)};window.addEventListener(\"beforeunload\",e),window.addEventListener(\"pagehide\",e),document.addEventListener(\"visibilitychange\",()=>{document.hidden&&!s.beaconSent&&(n(\"Page hidden - sending final beacon as precaution\"),e())}),n(\"Unload handlers attached\")}(),s.heartbeatTimer||(s.heartbeatTimer=setInterval(()=>{s.totalTimeInView>0&&(n(\"Sending heartbeat beacon\"),l(\"heartbeat\"))},t.heartbeatInterval),n(\"Heartbeat beacon started (interval: \"+t.heartbeatInterval/1e3+\"s)\")),n(\"Attention tracking initialized successfully\")}!function(){try{n(\"Gnomon snippet v0.4.0 starting...\"),n(\"Config:\",t),function(){const e=\"IntersectionObserver\"in window,i=\"hidden\"in document,t=\"sendBeacon\"in navigator;return e||n(\"IntersectionObserver not supported\"),i||n(\"Page Visibility API not supported\"),t||n(\"navigator.sendBeacon not supported, will use fetch fallback\"),s.browserSupport=e&&i,s.measuredImpression=s.browserSupport?1:0,s.browserSupport}()||n(\"Browser does not support required APIs - tracking limited\"),function(){if(\"function\"==typeof window.__tcfapi){s.cmpDetected=!0;try{window.__tcfapi(\"getTCData\",2,(e,i)=>{if(i&&e){const i=e.purpose&&e.purpose.consents&&e.purpose.consents[7];i?s.consentStatus=\"granted\":e.purpose&&e.purpose.consents?s.consentStatus=\"denied\":s.consentStatus=\"not_confirmed\",n(`TCF consent check: ${s.consentStatus} (Purpose 7: ${i})`)}})}catch(e){n(\"Error checking TCF consent:\",e),s.consentStatus=\"not_confirmed\"}}else n(\"No CMP detected\"),s.consentStatus=\"no_cmp\"}(),\"loading\"===document.readyState?document.addEventListener(\"DOMContentLoaded\",b):b()}catch(e){t.debug&&console.error(\"[Gnomon] Fatal error:\",e)}}()}();";
// Secrets required (set via `wrangler secret put`):
// SUPABASE_URL      — e.g. https://abcdefghijkl.supabase.co
// SUPABASE_ANON_KEY — anon/public key from Supabase Settings → API

// ============================================================================
// MAIN HANDLER
// ============================================================================

/**
 * WHY: Cloudflare Workers use a fetch event handler. Every incoming HTTP
 * request triggers this function.
 */
export default {
  async fetch(request, env, ctx) {
    // Parse URL once upfront — used by all route handlers below
    const url = new URL(request.url);

    // Handle CORS preflight requests
    if (request.method === 'OPTIONS') {
      return handleCORS();
    }

    // GET /snippet — serve the minified attention measurement snippet
    if (request.method === 'GET' && url.pathname === '/snippet') {
      return new Response(SNIPPET_JS, {
        status: 200,
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          'Access-Control-Allow-Origin': '*',
        }
      });
    }

    // GET /pixel — 1x1 transparent GIF for platforms that only accept image URLs
    // (exchange nurl/burl, Beeswax notification URLs, DV360 impression pixels)
    // Query params: cid=campaignId, pid=placementId, rid=creativeId, sz=adSize,
    //               domain=publisherDomain, url=pageUrl
    if (request.method === 'GET' && url.pathname === '/pixel') {
      return await handlePixelRequest(url, request, env, ctx);
    }

    // Only accept POST requests to /beacon
    if (request.method !== 'POST') {
      return new Response('Method not allowed', {
        status: 405,
        headers: getCORSHeaders()
      });
    }

    if (url.pathname !== '/beacon') {
      return new Response('Not found', {
        status: 404,
        headers: getCORSHeaders()
      });
    }

    try {
      // Parse the JSON payload from the beacon
      const payload = await request.json();

      // Validate the payload
      const validation = validatePayload(payload);
      if (!validation.valid) {
        console.error('Invalid payload:', validation.error);
        return new Response('Bad request: ' + validation.error, {
          status: 400,
          headers: getCORSHeaders()
        });
      }

      // Insert the data into Supabase
      await appendToSupabase(payload, env);

      // Return 204 No Content (standard for beacons)
      // WHY: navigator.sendBeacon() doesn't read responses, so we just
      // acknowledge success with an empty 204
      return new Response(null, {
        status: 204,
        headers: getCORSHeaders()
      });

    } catch (error) {
      console.error('Error processing beacon:', error);

      // Return 500 but still include CORS headers
      return new Response('Internal server error', {
        status: 500,
        headers: getCORSHeaders()
      });
    }
  }
};

// ============================================================================
// PIXEL ENDPOINT — Image-based impression tracking
// ============================================================================

/**
 * Handles GET /pixel requests from platforms that cannot execute JavaScript
 * (exchange nurl, Beeswax nurl/burl, DV360 impression pixel slots, etc.).
 *
 * Returns a 1x1 transparent GIF and logs a delivered_impression to Supabase.
 * Since no JS is running on the client, measurement signals (viewability, time-in-view)
 * are not available — measured_impression is always 0 for pixel beacons.
 *
 * URL format:
 *   /pixel?cid=CAMPAIGN_ID&pid=PLACEMENT_ID&rid=CREATIVE_ID&sz=300x250&domain=publisher.com
 *
 * DV360 example:
 *   /pixel?cid=${CAMPAIGN_ID}&pid=${IO_ID}&rid=${CREATIVE_ID}&sz=300x250
 *
 * Beeswax example (in bid response nurl):
 *   /pixel?cid=${CAMPAIGN_ID}&pid=${LINE_ITEM_ID}&rid=${CREATIVE_ID}&sz=300x250&domain=${SITE_DOMAIN}
 */
async function handlePixelRequest(url, request, env, ctx) {
  const p = url.searchParams;
  const now = new Date().toISOString();
  const impressionId = 'gnp_' + Math.random().toString(36).substr(2, 12);

  // Best-effort referer extraction for publisher domain
  const referer = request.headers.get('referer') || '';
  let refererDomain = '';
  try {
    if (referer) refererDomain = new URL(referer).hostname;
  } catch (e) {}

  const payload = {
    impression_id:             impressionId,
    campaign_id:               p.get('cid') || 'unknown',
    placement_id:              p.get('pid') || 'unknown',
    creative_id:               p.get('rid') || 'unknown',
    publisher_domain:          p.get('domain') || refererDomain || 'unknown',
    device_type:               'unknown',
    page_url:                  (p.get('url') || '').substring(0, 200),
    timestamp_served:          now,
    timestamp_first_view:      null,
    timestamp_last_view:       null,
    total_time_in_view_sec:    0,
    peak_continuous_view_sec:  0,
    max_visibility_pct:        0,
    avg_visibility_pct:        0,
    visibility_sessions:       0,
    tab_active:                null,
    tab_hidden_duration_sec:   0,
    window_focused:            null,
    viewable_mrc:              false,
    viewable_gnomon_premium:   false,
    viewable_groupm:           false,
    attention_score:           0,
    attention_band:            'negligible',
    ad_load_type:              'pixel',
    beacon_type:               'pixel',
    browser_support:           false,
    consent_status:            'no_cmp',
    delivered_impression:      1,
    measured_impression:       0,  // No JS = no viewability measurement
    ad_size:                   p.get('sz') || 'unknown',
    time_to_first_view_sec:    null,
  };

  // Write to Supabase (non-blocking — pixel response fires immediately)
  ctx.waitUntil(
    appendToSupabase(payload, env).catch((err) => {
      console.error('Pixel: failed to insert into Supabase:', err);
    })
  );

  // Return the 1x1 transparent GIF with cache-busting headers
  return new Response(PIXEL_GIF, {
    status: 200,
    headers: {
      'Content-Type':                'image/gif',
      'Cache-Control':               'no-cache, no-store, must-revalidate',
      'Pragma':                      'no-cache',
      'Expires':                     '0',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

// ============================================================================
// CORS HANDLING
// ============================================================================

/**
 * WHY: Cross-Origin Resource Sharing (CORS) headers are required because
 * beacons are sent from publisher pages to this Worker.
 * to our Worker endpoint.
 *
 * Without these headers, browsers will block the request.
 */
function getCORSHeaders() {
  return {
    'Access-Control-Allow-Origin': '*', // Allow any origin
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*', // Allow all headers
    'Access-Control-Max-Age': '86400', // Cache preflight for 24 hours
  };
}

function handleCORS() {
  return new Response(null, {
    status: 200,
    headers: getCORSHeaders()
  });
}

// ============================================================================
// PAYLOAD VALIDATION
// ============================================================================

/**
 * WHY: We validate the payload to ensure we don't write garbage data to
 * the database. Required fields must be present and have valid types.
 */
function validatePayload(payload) {
  // Required fields
  const requiredFields = [
    'impression_id',
    'campaign_id',
    'placement_id',
    'creative_id',
    'timestamp_served',
  ];

  // Check all required fields are present
  for (const field of requiredFields) {
    if (!payload[field]) {
      return {
        valid: false,
        error: `Missing required field: ${field}`
      };
    }
  }

  // gnm_ is a JavaScript beacon. gnp_ is a pixel beacon.
  const impressionPrefixes = ['gnm_', 'gnp_'];
  const impressionId = payload.impression_id;
  const knownPrefix = impressionPrefixes.some(function(prefix) {
    return impressionId.startsWith(prefix);
  });
  if (!knownPrefix) {
    return {
      valid: false,
      error: 'Invalid impression_id format (must start with gnm_ or gnp_)'
    };
  }

  // Validate attention_score range (0-100)
  if (typeof payload.attention_score !== 'number' ||
      payload.attention_score < 0 ||
      payload.attention_score > 100) {
    return {
      valid: false,
      error: 'Invalid attention_score (must be 0-100)'
    };
  }

  return { valid: true };
}

// ============================================================================
// SUPABASE INTEGRATION
// ============================================================================

/**
 * WHY: Supabase exposes a REST API (PostgREST) that accepts standard JSON
 * inserts. Authentication is a simple API key header — no JWT signing,
 * no OAuth2 token exchange required.
 *
 * The payload field names match the database column names exactly, so we
 * can POST the payload object directly without any remapping.
 *
 * FLOW:
 * 1. POST the payload JSON to /rest/v1/raw_data
 * 2. Include the anon key as both apikey and Authorization headers
 * 3. Supabase inserts the row and returns 201 Created
 */
function normalizePayload(payload) {
  return payload;
}

async function postRawData(payload, env) {
  return fetch(`${env.SUPABASE_URL}/rest/v1/raw_data`, {
    method: 'POST',
    headers: {
      'apikey':        env.SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${env.SUPABASE_ANON_KEY}`,
      'Content-Type':  'application/json',
      // Return=minimal means don't send back the inserted row — faster response
      'Prefer':        'return=minimal',
    },
    body: JSON.stringify(payload),
  });
}

async function appendToSupabase(payload, env) {
  normalizePayload(payload);
  const response = await postRawData(payload, env);
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Supabase error: ${response.status} ${error}`);
  }

  console.log('Successfully inserted row into Supabase');
}

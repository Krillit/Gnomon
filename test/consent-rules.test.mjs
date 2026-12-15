/**
 * Run: node test/consent-rules.test.mjs
 * Covers page address modes, TCF purpose bits, and the pixel insert decision.
 * A second block loads src/gnomon.js in a sandbox and checks the consent gate.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import {
  pageUrl,
  pixelMayInsert,
  pixelConsentRequired,
  purposeConsentBit,
  tcfPurposesGranted,
} from '../src/consent-rules.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function encodeBits(bits) {
  let out = '';
  for (let i = 0; i < bits.length; i += 6) {
    let value = 0;
    for (let b = 0; b < 6; b++) value = (value << 1) | (bits[i + b] ? 1 : 0);
    out += ALPHABET[value];
  }
  return out;
}

function tcWithPurposes(purposeNumbers) {
  const bits = new Array(152 + 24).fill(0);
  // Version field is 6 bits. Value 2 is 000010.
  bits[4] = 1;
  for (const number of purposeNumbers) bits[152 + (number - 1)] = 1;
  return encodeBits(bits);
}

const tests = [];
function check(name, fn) {
  tests.push({ name, fn });
}

check('page url path drops query and fragment', () => {
  assert.strictEqual(
    pageUrl('https://news.example/story?utm=1&id=9#section', 'path'),
    'https://news.example/story'
  );
});

check('page url path is the default', () => {
  assert.strictEqual(pageUrl('https://news.example/a?b=1', undefined), 'https://news.example/a');
});

check('page url full keeps the query and cuts at 200', () => {
  const long = 'https://news.example/a?' + 'x'.repeat(300);
  const stored = pageUrl(long, 'full');
  assert.strictEqual(stored.length, 200);
  assert.ok(stored.includes('?'));
});

check('page url none is empty', () => {
  assert.strictEqual(pageUrl('https://news.example/a?b=1#c', 'none'), '');
});

check('page url without a scheme keeps the path only', () => {
  assert.strictEqual(pageUrl('/story?utm=1', 'path'), '/story');
});

check('purpose bits 1 and 7', () => {
  const tc = tcWithPurposes([1, 7]);
  assert.strictEqual(purposeConsentBit(tc, 1), true);
  assert.strictEqual(purposeConsentBit(tc, 7), true);
  assert.strictEqual(purposeConsentBit(tc, 2), false);
  assert.strictEqual(tcfPurposesGranted(tc, [1, 7]), true);
});

check('purpose 1 alone is not enough', () => {
  assert.strictEqual(tcfPurposesGranted(tcWithPurposes([1]), [1, 7]), false);
});

check('invalid TC string is not consent', () => {
  assert.strictEqual(tcfPurposesGranted('not a tc string', [1, 7]), false);
  assert.strictEqual(tcfPurposesGranted('', [1, 7]), false);
});

check('pixel consent defaults to required', () => {
  assert.strictEqual(pixelConsentRequired(undefined), true);
  assert.strictEqual(pixelConsentRequired(''), true);
  assert.strictEqual(pixelConsentRequired('true'), true);
  assert.strictEqual(pixelConsentRequired('false'), false);
  assert.strictEqual(pixelConsentRequired('0'), false);
  assert.strictEqual(pixelConsentRequired('off'), false);
});

check('pixel does not insert when GDPR applies and consent is missing', () => {
  assert.strictEqual(pixelMayInsert({ gdpr: '1' }, true), false);
  assert.strictEqual(pixelMayInsert({}, true), false);
});

check('pixel inserts when GDPR does not apply', () => {
  assert.strictEqual(pixelMayInsert({ gdpr: '0' }, true), true);
  assert.strictEqual(pixelMayInsert({ gdpr: 'false' }, true), true);
});

check('pixel honours the consent parameter', () => {
  assert.strictEqual(pixelMayInsert({ gdpr: '1', consent: '1' }, true), true);
  assert.strictEqual(pixelMayInsert({ gdpr: '1', consent: 'granted' }, true), true);
  assert.strictEqual(pixelMayInsert({ gdpr: '1', consent: 'denied' }, true), false);
});

check('explicit denial wins over a TC string', () => {
  const tc = tcWithPurposes([1, 7]);
  assert.strictEqual(pixelMayInsert({ gdpr: '1', consent: '0', gdpr_consent: tc }, true), false);
});

check('pixel inserts on a TC string with purposes 1 and 7', () => {
  const tc = tcWithPurposes([1, 7]);
  assert.strictEqual(pixelMayInsert({ gdpr: '1', gdpr_consent: tc }, true), true);
  assert.strictEqual(pixelMayInsert({ gdpr: '1', gdpr_consent: tcWithPurposes([1]) }, true), false);
});

check('pixel inserts every row when consent is not required', () => {
  assert.strictEqual(pixelMayInsert({}, false), true);
});

function loadTag(config, extras) {
  const observers = [];
  const beacons = [];
  const element = { id: 'ad-container' };
  const context = {
    console,
    Date,
    Math,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    document: {
      readyState: 'complete',
      currentScript: null,
      hidden: false,
      documentElement: {},
      head: {},
      body: {},
      querySelector: (selector) => (selector === '#ad-container' ? element : null),
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    navigator: {
      userAgent: 'Test',
      sendBeacon: (url, body) => {
        beacons.push({ url, body });
        return true;
      },
    },
    IntersectionObserver: function IntersectionObserver() {
      observers.push('intersection');
      this.observe = () => {};
      this.disconnect = () => {};
    },
    MutationObserver: function MutationObserver() {
      observers.push('mutation');
      this.observe = () => {};
      this.disconnect = () => {};
    },
  };
  context.window = context;
  context.top = context;
  context.window.GNOMON_CONFIG = config;
  if (extras) Object.assign(context.window, extras);
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(new URL('../src/gnomon.js', import.meta.url), 'utf8'), context, { filename: 'gnomon.js' });
  return { context, observers, beacons };
}

check('tcf mode attaches no observer before consent', () => {
  let listener = null;
  const { observers } = loadTag(
    { consentMode: 'tcf', consentTimeoutMs: 5000, adContainerSelector: '#ad-container', debug: false },
    {
      __tcfapi: (command, version, callback) => {
        if (command === 'addEventListener') listener = callback;
      },
    }
  );
  assert.ok(listener, 'listener registered');
  assert.strictEqual(observers.length, 0);
  listener({
    eventStatus: 'tcloaded',
    gdprApplies: true,
    purpose: { consents: { 1: true, 7: false } },
  }, true);
  assert.strictEqual(observers.length, 0);
  listener({
    eventStatus: 'tcloaded',
    gdprApplies: true,
    purpose: { consents: { 1: true, 7: true } },
  }, true);
  assert.ok(observers.includes('intersection'));
});

check('gdprApplies false starts measurement', () => {
  let listener = null;
  const { observers } = loadTag(
    { consentMode: 'tcf', adContainerSelector: '#ad-container' },
    {
      __tcfapi: (command, version, callback) => {
        if (command === 'addEventListener') listener = callback;
      },
    }
  );
  listener({ eventStatus: 'tcloaded', gdprApplies: false, purpose: { consents: {} } }, true);
  assert.ok(observers.includes('intersection'));
});

check('cmp ui shown does not start measurement', () => {
  let listener = null;
  const { observers } = loadTag(
    { consentMode: 'tcf', adContainerSelector: '#ad-container' },
    {
      __tcfapi: (command, version, callback) => {
        if (command === 'addEventListener') listener = callback;
      },
    }
  );
  listener({
    eventStatus: 'cmpuishown',
    gdprApplies: true,
    purpose: { consents: { 1: true, 7: true } },
  }, true);
  assert.strictEqual(observers.length, 0);
});

check('off mode measures immediately', () => {
  const { observers } = loadTag({ consentMode: 'off', adContainerSelector: '#ad-container' });
  assert.ok(observers.includes('intersection'));
});

check('custom mode waits for the promise', async () => {
  let resolveConsent = null;
  const { observers } = loadTag({
    consentMode: 'custom',
    adContainerSelector: '#ad-container',
    consent: () => new Promise((resolve) => { resolveConsent = resolve; }),
  });
  assert.strictEqual(observers.length, 0);
  resolveConsent(true);
  await Promise.resolve();
  assert.ok(observers.includes('intersection'));
});

check('custom denial does not measure', async () => {
  const { observers } = loadTag({
    consentMode: 'custom',
    adContainerSelector: '#ad-container',
    consent: () => Promise.resolve(false),
  });
  await Promise.resolve();
  assert.strictEqual(observers.length, 0);
});

check('late consent after the timeout still starts', async () => {
  let listener = null;
  const { observers } = loadTag(
    { consentMode: 'tcf', consentTimeoutMs: 30, adContainerSelector: '#ad-container' },
    {
      __tcfapi: (command, version, callback) => {
        if (command === 'addEventListener') listener = callback;
      },
    }
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(observers.length, 0);
  listener({
    eventStatus: 'useractioncomplete',
    gdprApplies: true,
    purpose: { consents: { 1: true, 7: true } },
  }, true);
  assert.ok(observers.includes('intersection'));
});

check('default mode is tcf and does nothing without a CMP', async () => {
  const { observers } = loadTag({ adContainerSelector: '#ad-container', consentTimeoutMs: 40 });
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.strictEqual(observers.length, 0);
});

check('a second consent signal does not attach a second observer', () => {
  let listener = null;
  const { observers } = loadTag(
    { consentMode: 'tcf', adContainerSelector: '#ad-container' },
    {
      __tcfapi: (command, version, callback) => {
        if (command === 'addEventListener') listener = callback;
      },
    }
  );
  const signal = {
    eventStatus: 'tcloaded',
    gdprApplies: true,
    purpose: { consents: { 1: true, 7: true } },
  };
  listener(signal, true);
  listener(signal, true);
  assert.strictEqual(observers.filter((name) => name === 'intersection').length, 1);
});

const workerSource = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8');
check('worker uses the shared pixel decision', () => {
  assert.ok(workerSource.includes('pixelMayInsert'));
  assert.ok(workerSource.includes('PIXEL_REQUIRE_CONSENT'));
});

const tagSource = fs.readFileSync(new URL('../src/gnomon.js', import.meta.url), 'utf8');
check('tag keeps the page-url rule beside the shared module', () => {
  assert.ok(tagSource.includes('loc.origin'));
  assert.ok(tagSource.includes("consentMode: 'tcf'"));
  assert.ok(tagSource.includes("window.__tcfapi('addEventListener'"));
});

let passed = 0;
for (const test of tests) {
  await test.fn();
  passed += 1;
  console.log('ok', test.name);
}
console.log(passed + ' checks passed');
// The tag starts intervals after consent. Exit so those timers do not keep the process open.
process.exit(0);

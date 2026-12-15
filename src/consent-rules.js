/**
 * Shared consent and page-address rules.
 *
 * The tag in src/gnomon.js stays one file and does not import this module.
 * It uses the live TCF API for the same purpose check (purposes 1 and 7).
 * The Worker imports this module for the pixel, which only has a TC string.
 * Keep pageUrl() in sync with the tag's storedPageUrl().
 *
 * TCF v2 core string: purpose consent is 24 bits starting at bit 152.
 * Purpose 1 is bit 152. Purpose 7 is bit 158. Bits are most-significant first.
 * The template has no IAB vendor id, so this check is purpose-level only.
 */

const TCF_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// Purpose consent field starts after the fixed core header (IAB TCF v2).
const PURPOSE_CONSENT_BIT = 152;

export function purposeConsentBit(tcString, purposeNumber) {
  if (!tcString || purposeNumber < 1 || purposeNumber > 24) return false;
  const core = String(tcString).split('.')[0];
  const bitIndex = PURPOSE_CONSENT_BIT + (purposeNumber - 1);
  const charIndex = Math.floor(bitIndex / 6);
  if (charIndex >= core.length) return false;
  const value = TCF_ALPHABET.indexOf(core.charAt(charIndex));
  if (value < 0) return false;
  const shift = 5 - (bitIndex % 6);
  return ((value >> shift) & 1) === 1;
}

export function tcfPurposesGranted(tcString, purposes) {
  const list = purposes || [1, 7];
  for (let i = 0; i < list.length; i++) {
    if (!purposeConsentBit(tcString, list[i])) return false;
  }
  return list.length > 0;
}

/**
 * path: origin + pathname, no query, no fragment.
 * full: the address, cut at 200 characters.
 * none: empty string.
 */
export function pageUrl(input, mode) {
  const raw = input == null ? '' : String(input);
  const selected = mode === 'full' || mode === 'none' || mode === 'path' ? mode : 'path';
  if (selected === 'none') return '';
  if (selected === 'full') return raw.substring(0, 200);
  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
    const parsed = hasScheme ? new URL(raw) : new URL(raw, 'https://placeholder.invalid');
    if (!hasScheme) return (parsed.pathname || '/').substring(0, 200);
    return (parsed.origin + parsed.pathname).substring(0, 200);
  } catch (e) {
    return raw.split('#')[0].split('?')[0].substring(0, 200);
  }
}

/**
 * Unset, empty, and any value other than false/0/no/off mean consent is required.
 * The pixel then fails closed when GDPR applies and no consent signal is present.
 */
export function pixelConsentRequired(envValue) {
  if (envValue === undefined || envValue === null || envValue === '') return true;
  const value = String(envValue).toLowerCase();
  return !(value === 'false' || value === '0' || value === 'no' || value === 'off');
}

/**
 * Insert a pixel row only when consent is present, or when GDPR does not apply.
 * Missing gdpr is treated as GDPR applying.
 * An explicit consent denial blocks the row even if a TC string is also present.
 */
export function pixelMayInsert(params, requireConsent) {
  if (!requireConsent) return true;
  const source = params || {};
  const gdpr = String(source.gdpr == null ? '' : source.gdpr).toLowerCase();
  if (gdpr === '0' || gdpr === 'false') return true;
  const consent = String(source.consent == null ? '' : source.consent).toLowerCase();
  if (consent === '0' || consent === 'false' || consent === 'denied') return false;
  if (consent === '1' || consent === 'true' || consent === 'granted') return true;
  const tcString = source.gdprConsent || source.gdpr_consent || '';
  return tcfPurposesGranted(tcString, [1, 7]);
}

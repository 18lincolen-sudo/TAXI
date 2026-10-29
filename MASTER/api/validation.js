import { isPublicContentKey } from '../shared/contentRegistry.js';

export const SITE_KEYS = Object.freeze(['passenger', 'driver', 'admin']);
export const CONTENT_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
export const MAX_CONTENT_LENGTH = 20_000;

export function isValidSiteKey(value) {
  return SITE_KEYS.includes(value);
}

export { isPublicContentKey };

export function validateContentValue(value) {
  return typeof value === 'string'
    && value.length <= MAX_CONTENT_LENGTH
    && !value.includes('\u0000');
}

export function validateRevision(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function validateConfirmation(value, expected) {
  return typeof value === 'string' && value === expected;
}

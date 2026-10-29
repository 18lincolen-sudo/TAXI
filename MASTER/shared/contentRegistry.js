export const SITE_CONTENT_LOCALES = Object.freeze(['he', 'en', 'ru', 'fr', 'am']);

const passengerKeys = [
  'home.hero.eyebrow',
  'home.hero.title.first',
  'home.hero.title.second',
  'home.hero.description'
].flatMap(field => SITE_CONTENT_LOCALES.map(locale => `${field}.${locale}`));

export const PUBLIC_CONTENT_KEYS = Object.freeze({
  passenger: Object.freeze(passengerKeys),
  driver: Object.freeze([
    'login.hero.eyebrow',
    'login.hero.title',
    'login.hero.description'
  ]),
  admin: Object.freeze([
    'login.brand.tagline'
  ])
});

export function isPublicContentKey(site, key) {
  return PUBLIC_CONTENT_KEYS[site]?.includes(key) === true;
}

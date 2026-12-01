export const PASSENGER_ROUTES = {
  home: '/',
  order: '/order',
  orderLegacy: '/order-taxi',
  trackOrder: '/track-order',
  profile: '/profile',
  rateRide: '/rate-ride',
  rideDetails: '/ride/:orderId',
  privacyPolicy: '/privacy-policy',
  termsOfUse: '/terms-of-use',
  about: '/about',
  services: '/services',
  smartPreview: '/smart-preview',
  compare: '/compare',
  faq: '/faq',
  blog: '/blog',
  blogPost: '/blog/:slug',
  blogPage: '/blog-page',
} as const;

export const DRIVER_ROUTES = {
  home: '/',
  // [FIX D1] Canonical portal path - the actual component renders here
  portal: '/driver/portal',
  portalLegacy: '/driver',
  login: '/driver/login',
  register: '/register-driver',
  verifyWhatsApp: '/driver/verify-whatsapp',
  acceptRide: '/accept-ride',
  completeRide: '/complete-ride',
  // [FIX D2/D3] Backwards compat: redirect old /complete-ride/:orderId to /ride/:orderId
  rideDetailsBackCompat: '/ride/:orderId',
  rideDetails: '/ride/:orderId',
  payment: '/payment',
} as const;

export const ADMIN_ROUTES = {
  home: '/',
  dashboard: '/dashboard',
  dashboardLegacy: '/admin',
  login: '/login',
  analytics: '/analytics',
  settings: '/settings',
  manualAddDriver: '/manual-add-driver',
  marketing: '/marketing',
  publish: '/publish',
  driverDetails: '/driver/:driverId',
} as const;

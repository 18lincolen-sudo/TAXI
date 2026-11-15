/**
 * Centralized Storage Keys Enum
 * Single source of truth for all localStorage keys in the system
 * [FIX D7] Prevents scattered key strings throughout the codebase
 */
export const STORAGE_KEYS = {
  SCRIPT_URL: 'taxi_app_script_url',
  SCRIPT_URL_LEGACY_V3: 'taxi_app_script_url_v3',
  ADMIN_TOKEN: 'taxi_auth_token',
  ADMIN_TOKEN_LEGACY: 'taxi_admin_token',
  ADMIN_EXPIRES_AT: 'taxi_auth_expires_at',
  DRIVER_TOKEN: 'taxi_driver_token',
  DRIVER_ID: 'taxi_driver_id',
  DRIVER_PHONE: 'driver_phone',
  /** 'online' | 'offline': the driver's own availability choice, kept across reloads. */
  DRIVER_AVAILABILITY: 'taxi_driver_availability',
  /** Prefix + normalized phone: set once the driver accepted the terms on this device. */
  DRIVER_TERMS_ACCEPTED_PREFIX: 'taxi_driver_terms_accepted_',
  /** sessionStorage: where to send the driver after logging in (ride or payment link). */
  DRIVER_LOGIN_RETURN: 'taxi_driver_login_return',
  PASSENGER_PHONE: 'taxi_passenger_phone',
  PASSENGER_TOKEN: 'taxi_passenger_token',
} as const;

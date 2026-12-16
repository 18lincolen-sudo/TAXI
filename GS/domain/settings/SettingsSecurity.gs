function _getSettingsSecurityMembers() {
  return {
  _canonicalizeSettingKey: (key) => {
    const raw = String(key || '').trim();
    if (!raw) return '';

    const aliases = {
      WHATSAPP_RENDER_URL: ['WHATSAPPRENDERURL'],
      WHATSAPP_BRIDGE_URL: ['WHATSAPPBRIDGEURL'],
      WHATSAPP_FALLBACK_URL: ['WHATSAPPFALLBACKURL'],
      WHATSAPP_BRIDGE_URL_UPDATED_AT: ['WHATSAPPBRIDGEURLUPDATEDAT'],
      WHATSAPP_BRIDGE_URL_UPDATED_BY: ['WHATSAPPBRIDGEURLUPDATEDBY'],
      WHATSAPP_BRIDGE_TUNNEL_TYPE: ['WHATSAPPBRIDGETUNNELTYPE'],
      BRIDGE_MODE: ['BRIDGEMODE'],
      BRIDGE_API_KEY: ['BRIDGEAPIKEY'],
      FIREBASE_DB_URL: ['FIREBASEDBURL'],
      FIREBASE_PROJECT_ID: ['FIREBASEPROJECTID'],
      FIREBASE_AUTH_SECRET: ['FIREBASEAUTHSECRET'],
      FIREBASE_API_KEY: ['FIREBASEAPIKEY'],
      FIREBASE_CLIENT_EMAIL: ['FIREBASECLIENTEMAIL'],
      FIREBASE_PRIVATE_KEY: ['FIREBASEPRIVATEKEY'],
      GOOGLE_MAPS_API_KEY: ['GOOGLEMAPSAPIKEY', 'googleMapsApiKey'],
      SCRIPTS_URL: ['SCRIPTSURL'],
      TELEGRAM_BOT_TOKEN: ['TELEGRAMBOTTOKEN'],
      TELEGRAM_CHAT_ID: ['TELEGRAMCHATID'],
      TELEGRAM_WEBHOOK_SECRET: ['TELEGRAMWEBHOOKSECRET'],
      TELEGRAM_WEBHOOK_TOKEN: ['TELEGRAMWEBHOOKTOKEN'],
      ENABLE_WHATSAPP: ['ENABLEWHATSAPP'],
      ENABLE_TELEGRAM: ['ENABLETELEGRAM'],
      ENABLE_AUTO_BOT: ['ENABLEAUTOBOT', 'ENABLE_AUTOBOT'],
      MAINTENANCE_MODE: ['MAINTENANCEMODE'],
      DEFAULT_RADIUS_KM: ['DEFAULTRADIUSKM'],
      BASE_PRICE: ['BASEPRICE'],
      PRICE_PER_KM: ['PRICEPERKM'],
      STATION_COMMISSION_PCT: ['STATIONCOMMISSIONPCT'],
      STATION_PAYMENT_PHONE: ['STATIONPAYMENTPHONE', 'stationPaymentPhone'],
      STATION_PAYPAL_EMAIL: ['STATIONPAYPALEMAIL'],
      COMPANY_NAME: ['COMPANYNAME'],
      ADMIN_EMAIL: ['ADMINEMAIL'],
      ADMIN_PASSWORD: ['ADMINPASSWORD'],
      ADMIN_SALT: ['ADMINSALT'],
      SERVER_SPOT: ['SERVERSPOT'],
      TARGET_GROUP_JID: ['TARGETGROUPJID'],
      GH_API_KEY: ['GHAPIKEY'],
      BRIDGE_HEARTBEAT_INTERVAL_MINUTES: ['BRIDGEHEARTBEATINTERVALMINUTES'],
      WHATSAPP_BOT_NUMBER: ['WHATSAPPBOTNUMBER'],
      WHATSAPP_BOT_NUMBER_PASSENGER: ['WHATSAPPBOTNUMBERPASSENGER'],
      WHATSAPP_BOT_NUMBER_DRIVER: ['WHATSAPPBOTNUMBERDRIVER'],
      WHATSAPP_BOT_NUMBER_ADMIN: ['WHATSAPPBOTNUMBERADMIN'],
      APP_URL: ['APPURL'],
      DRIVER_APP_URL: ['DRIVERAPPURL'],
      ADMIN_APP_URL: ['ADMINAPPURL'],
      JWT_SECRET: ['JWTSECRET'],
      PEAK_MORNING_START: ['PEAKMORNINGSTART'],
      PEAK_MORNING_END: ['PEAKMORNINGEND'],
      PEAK_MORNING_MULTIPLIER: ['PEAKMORNINGMULTIPLIER'],
      PEAK_EVENING_START: ['PEAKEVENINGSTART'],
      PEAK_EVENING_END: ['PEAKEVENINGEND'],
      PEAK_EVENING_MULTIPLIER: ['PEAKEVENINGMULTIPLIER'],
      PEAK_NIGHT_START: ['PEAKNIGHTSTART'],
      PEAK_NIGHT_END: ['PEAKNIGHTEND'],
      PEAK_NIGHT_MULTIPLIER: ['PEAKNIGHTMULTIPLIER'],
      LOGIN_MAX_ATTEMPTS: ['LOGINMAXATTEMPTS'],
      LOGIN_LOCKOUT_MINUTES: ['LOGINLOCKOUTMINUTES'],
      MARKETING_BUDGET_GOOGLE: ['MARKETINGBUDGETGOOGLE'],
      MARKETING_BUDGET_FACEBOOK: ['MARKETINGBUDGETFACEBOOK'],
      MARKETING_BUDGET_INSTAGRAM: ['MARKETINGBUDGETINSTAGRAM'],
      FACEBOOK_ADS_ACCOUNT_ID: ['FACEBOOKADSACCOUNTID'],
      FACEBOOK_ADS_ACCESS_TOKEN: ['FACEBOOKADSACCESSTOKEN'],
      GOOGLE_ADS_EXTERNAL_SHEET_URL: ['GOOGLEADSEXTERNALSHEETURL'],
      PUBLISH_TELEGRAM_BOT_TOKEN: ['PUBLISHTELEGRAMBOTTOKEN'],
      PUBLISH_TELEGRAM_CHANNEL_ID: ['PUBLISHTELEGRAMCHANNELID'],
      PUBLISH_FACEBOOK_PAGE_ID: ['PUBLISHFACEBOOKPAGEID'],
      PUBLISH_FACEBOOK_PAGE_TOKEN: ['PUBLISHFACEBOOKPAGETOKEN'],
      PUBLISH_BLOGGER_BLOG_ID: ['PUBLISHBLOGGERBLOGID'],
      PUBLISH_GBUSINESS_LOCATION_NAME: ['PUBLISHGBUSINESSLOCATIONNAME'],
      PAYMENT_REQUESTS_ENABLED: ['PAYMENTREQUESTSENABLED', 'PAYMENT_rEQUESTS_eNABLED'],
      FREE_RIDES_PER_NEW_DRIVER: ['FREERIDESPERNEWDRIVER', 'FREE_rIDES_pER_nEW_dRIVER'],
      REQUIRE_DRIVER_APPROVAL: ['REQUIREDRIVERAPPROVAL', 'REQUIRE_dRIVER_aPPROVAL'],
      VEHICLE_CHECK_MODE: ['VEHICLECHECKMODE', 'VEHICLE_cHECK_mODE'],
      VEHICLE_AUTO_APPROVE: ['VEHICLEAUTOAPPROVE', 'VEHICLE_aUTO_aPPROVE'],
      VEHICLE_BLOCK_EXPIRED_TEST: ['VEHICLEBLOCKEXPIREDTEST', 'VEHICLE_bLOCK_eXPIRED_tEST'],
      VEHICLE_TEST_WARN_DAYS: ['VEHICLETESTWARNDAYS', 'VEHICLE_tEST_wARN_dAYS'],
      DISABLE_SETTINGS_CLEANUP: ['DISABLESETTINGSCLEANUP'],
      TIMEZONE: ['TIMEZONE'],
      LAST_ORDER_ID: ['LASTORDERID'],
      LAST_DRIVER_ID: ['LASTDRIVERID']
    };

    const rawCompact = raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
    for (const canonical of Object.keys(aliases)) {
      if (raw === canonical || aliases[canonical].includes(raw)) return canonical;
      if (aliases[canonical].some(alias =>
        alias.replace(/[^a-z0-9]/gi, '').toLowerCase() === rawCompact
      )) return canonical;
    }
    return raw;
  },
  _isConfigKey: (key) => {
    const canonical = SettingsService._canonicalizeSettingKey(key);
    return DEFAULT_SETTINGS.some(item => item.key === canonical);
  },
  _isInternalKey: (key) => {
    const raw = String(key || '').trim();
    const normalized = raw
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
    const compact = raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
    return normalized === 'dashboard_stats_counters_v1' ||
    normalized === 'payment_requests_enabled_default_off_v1' ||
      normalized.startsWith('dashboard_') ||
      normalized.startsWith('active_') ||
      normalized.startsWith('driver_invite_') ||
      normalized.startsWith('post_create_queue_') ||
      normalized.startsWith('assignment_queue_') ||
      normalized.startsWith('payment_driver_queue_') ||
      normalized.startsWith('payment_customer_queue_') ||
      normalized.startsWith('completion_driver_queue_') ||
      normalized.startsWith('completion_customer_queue_') ||
      normalized.startsWith('channel_notification_queue_') ||
      normalized.startsWith('inflight_') ||
      normalized.startsWith('retry_') ||
      normalized.startsWith('unassigned_order_attempt') ||
      normalized.startsWith('pilot_metrics') ||
      normalized.startsWith('pilot_notification_failures') ||
      normalized === 'tg_alert_cooldown' ||
      normalized === 'stats_formulas_version' ||
      normalized === 'admin_salt' ||
      normalized === 'admin_token' ||
      normalized === 'last_order_id' ||
      normalized === 'last_driver_id' ||
      normalized.startsWith('unassigned') ||
      compact === 'adminsalt' ||
      compact === 'admintoken' ||
      compact === 'lastorderid' ||
      compact === 'lastdriverid' ||
      compact === 'tgalertcooldown' ||
      compact === 'statsformulasversion' ||
      compact.startsWith('unassignedorderattempt') ||
      compact.startsWith('pilotmetrics') ||
      compact.startsWith('pilotnotificationfailures');
  },
  _stripInternalKeys: (map) => {
    Object.keys(map || {}).forEach(key => {
      if (SettingsService._isInternalKey(key)) delete map[key];
    });
    return map || {};
  },
  };
}

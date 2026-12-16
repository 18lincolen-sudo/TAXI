function _getSettingsActionHandlers() {
  return {
  // Config & Dash
  'getSettings': (p) => SettingsService.getAdminClientSettings(p),
  'getSystemSettings': (p, s, t) => {
    // Public pages need non-secret settings such as maps/pricing/site config.
    // Bridge credentials remain server-side even for authenticated admin clients.
    if (Utils.checkAuth(t, 'admin', s)) return SettingsService.getAdminClientSettings(p);
    return SettingsService.getPublicSettings(p);
  },
  'saveSettings': (p, s) => SettingsService.save(p.settings || p, {
    mode: p.mode,
    deleteKeys: p.deleteKeys
  }),
  };
}

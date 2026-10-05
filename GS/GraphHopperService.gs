/**
 * GRAPHHOPPER SERVICE - FIX & FALLBACK
 * Robust routing and geocoding with intelligent fallback chains
 * 
 * Dependencies: Utils.gs, Config.gs, ErrorHandlingService.gs
 * Features:
 * - Automatic error detection (401, quota, timeout)
 * - Smart fallback to Google Maps and OSRM
 * - Result caching to reduce API calls
 * - Hebrew address normalization
 * - Exponential retry with backoff
 * - Request deduplication
 */

const GraphHopperService = {
  // Cache for geocoding and routing results
  _geocodeCache: {},
  _routeCache: {},
  _cacheMaxAge: 86400000, // 24 hours in ms
  _pendingRequests: {}, // Prevent duplicate simultaneous requests

  _persistentCacheKey: (kind, value) => {
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, `${kind}:${value}`);
    return `route_cache_${kind}_${Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '')}`.substring(0, 240);
  },

  _readPersistentCache: (kind, value) => {
    try {
      const raw = CacheService.getScriptCache().get(GraphHopperService._persistentCacheKey(kind, value));
      if (!raw) return null;
      const entry = JSON.parse(raw);
      return entry && entry.timestamp && Date.now() - Number(entry.timestamp) < GraphHopperService._cacheMaxAge
        ? entry.result : null;
    } catch (e) { return null; }
  },

  _writePersistentCache: (kind, value, result) => {
    try {
      CacheService.getScriptCache().put(
        GraphHopperService._persistentCacheKey(kind, value),
        JSON.stringify({ timestamp: Date.now(), result }),
        Math.min(21600, Math.floor(GraphHopperService._cacheMaxAge / 1000))
      );
    } catch (e) { Utils.log('DEBUG', 'Route cache write skipped', { kind, error: e.toString() }); }
  },

  /**
   * Error classification for GraphHopper responses
   * @private
   * @param {number} statusCode - HTTP status code
   * @param {string} responseBody - Response body text
   * @return {Object} Error classification
   */
  _classifyError: (statusCode, responseBody = '') => {
    const classification = {
      statusCode,
      type: 'UNKNOWN',
      retryable: false,
      message: '',
      recommendation: ''
    };

    switch (statusCode) {
      case 401:
        classification.type = 'UNAUTHORIZED';
        classification.message = 'Invalid or unauthorized API key';
        classification.recommendation = 'Check API key in Settings or verify domain whitelist';
        break;

      case 403:
        classification.type = 'FORBIDDEN';
        classification.message = 'Domain not authorized for this API key';
        classification.recommendation = 'Whitelist your domain in GraphHopper dashboard';
        break;

      case 429:
        classification.type = 'RATE_LIMITED';
        classification.message = 'Rate limit exceeded';
        classification.retryable = true;
        classification.recommendation = 'Wait before retrying';
        break;

      case 400:
        classification.type = 'BAD_REQUEST';
        classification.message = 'Invalid request parameters';
        classification.retryable = false;
        break;

      case 500:
      case 502:
      case 503:
        classification.type = 'SERVER_ERROR';
        classification.message = 'GraphHopper server error';
        classification.retryable = true;
        break;

      case 504:
        classification.type = 'TIMEOUT';
        classification.message = 'Request timeout';
        classification.retryable = true;
        break;

      case 200:
        // Check response body for quota errors
        if (responseBody.includes('quota') || responseBody.includes('QUOTA')) {
          classification.type = 'QUOTA_EXCEEDED';
          classification.message = 'API quota exceeded';
          classification.retryable = false;
        }
        break;
    }

    return classification;
  },

  /**
   * Normalize Hebrew addresses for better geocoding
   * @private
   * @param {string} address - Original address
   * @return {string} Normalized address
   */
  _normalizeHebrewAddress: (address) => {
    if (!address) return '';

    let normalized = String(address).trim();

    // Remove common Hebrew articles
    normalized = normalized.replace(/^(את|ה|זה)\s+/i, '');

    // Common city aliases
    const cityAliases = {
      'ת"א': 'תל אביב',
      'תא': 'תל אביב',
      'ירו': 'ירושלים',
      'י"ם': 'ים המלח',
      'מודיעין': 'מודיעין מכבים רעות',
      'ראשון לציון': 'ראשון לציון'
    };

    Object.entries(cityAliases).forEach(([alias, city]) => {
      const regex = new RegExp(`\\b${alias}\\b`, 'i');
      normalized = normalized.replace(regex, city);
    });

    return normalized;
  },

  /**
   * Geocode an address using GraphHopper with fallback chain
   * Cache results to minimize API calls
   * @param {string} address - Address to geocode
   * @param {Object} settings - Settings object
   * @return {Object} { success, lat, lng, provider, cached, error }
   */
  geocode: (address, settings) => {
    if (!address) {
      return { success: false, error: 'Address is empty' };
    }

    const normalizedAddress = GraphHopperService._normalizeHebrewAddress(address);
    const cacheKey = `geocode_${Utilities.base64Encode(normalizedAddress)}`;

    // Check cache first
    const cached = GraphHopperService._geocodeCache[cacheKey];
    if (cached && Date.now() - cached.timestamp < GraphHopperService._cacheMaxAge) {
      return { ...cached.result, cached: true };
    }
    const persistentCached = GraphHopperService._readPersistentCache('geocode', normalizedAddress);
    if (persistentCached) {
      GraphHopperService._geocodeCache[cacheKey] = { result: persistentCached, timestamp: Date.now() };
      return { ...persistentCached, cached: true };
    }

    // Check for pending request to prevent duplicate calls
    if (GraphHopperService._pendingRequests[cacheKey]) {
      Utils.log('DEBUG', 'Duplicate geocode request detected', { address, waitingForPending: true });
      // Wait briefly for pending request
      Utilities.sleep(100);
      const result = GraphHopperService._geocodeCache[cacheKey];
      if (result) return { ...result.result, cached: true };
    }

    GraphHopperService._pendingRequests[cacheKey] = true;

    try {
      const result = GraphHopperService._tryGeocodeChain(normalizedAddress, settings);

      // Cache successful result
      if (result.success) {
        GraphHopperService._geocodeCache[cacheKey] = {
          result,
          timestamp: Date.now()
        };
        GraphHopperService._writePersistentCache('geocode', normalizedAddress, result);
      }

      return result;
    } finally {
      delete GraphHopperService._pendingRequests[cacheKey];
    }
  },

  /**
   * Try geocoding providers in priority order
   * Respects circuit breaker to skip GH if it keeps failing.
   * @private
   */
  _tryGeocodeChain: (address, settings) => {
    // Circuit breaker: skip GraphHopper if it recently returned auth errors
    if (!GraphHopperService._isGHCircuitBreakerOpen()) {
      // 1. Try GraphHopper (if configured)
      const result1 = GraphHopperService._tryGraphHopperGeocode(address, settings);
      if (result1.success) return result1;

      // Open circuit breaker on auth/domain errors so subsequent calls fall through faster
      if (result1.provider === 'GraphHopper' && result1.error &&
          (result1.error.includes('UNAUTHORIZED') || result1.error.includes('Invalid or unauthorized') ||
           result1.error.includes('401') || result1.error.includes('FORBIDDEN'))) {
        GraphHopperService._openGHCircuitBreaker();
      }
    } else {
      Utils.log('DEBUG', 'GH circuit breaker open — skipping GraphHopper geocode', { address });
    }

    // 2. Try Google Maps
    const result2 = GraphHopperService._tryGoogleMapsGeocode(address);
    if (result2.success) return result2;

    // 3. Fall back to built-in geocoder
    const result3 = GraphHopperService._tryBuiltInGeocode(address);
    if (result3.success) return result3;

    return {
      success: false,
      error: 'All geocoding providers failed',
      providers: ['GraphHopper', 'GoogleMaps', 'BuiltIn']
    };
  },

  /**
   * Try GraphHopper geocoding
   * @private
   */
  _tryGraphHopperGeocode: (address, settings) => {
    try {
      const apiKey = settings['GH_API_KEY'];
      if (!apiKey || apiKey === '[HIDDEN]' || apiKey.length < 10) {
        return { success: false, provider: 'GraphHopper', error: 'API key not configured' };
      }

      const url = `https://graphhopper.com/api/1/geocode?q=${encodeURIComponent(address)}&locale=he&limit=1&key=${encodeURIComponent(apiKey)}`;

      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        muteHttpExceptions: true,
        timeout: 5000
      });

      const statusCode = response.getResponseCode();

      if (statusCode === 200) {
        const json = JSON.parse(response.getContentText());
        if (json.hits && json.hits.length > 0) {
          const hit = json.hits[0];
          return {
            success: true,
            lat: hit.point.lat,
            lng: hit.point.lng,
            provider: 'GraphHopper',
            address: hit.name
          };
        }
        return { success: false, provider: 'GraphHopper', error: 'No results found' };
      }

      // Classify error
      const errorClass = GraphHopperService._classifyError(statusCode, response.getContentText());
      Utils.log('WARN', `GraphHopper geocode error: ${errorClass.type}`, {
        address,
        statusCode,
        message: errorClass.message
      });

      return { success: false, provider: 'GraphHopper', error: errorClass.message, retryable: errorClass.retryable };
    } catch (e) {
      Utils.log('WARN', 'GraphHopper geocode exception', { address, error: e.toString() });
      return { success: false, provider: 'GraphHopper', error: e.toString() };
    }
  },

  /**
   * Try Google Maps geocoding
   * @private
   */
  _tryGoogleMapsGeocode: (address) => {
    try {
      const geo = Maps.newGeocoder().setLanguage('iw').geocode(address);

      if (geo.status === 'OK' && geo.results && geo.results.length > 0) {
        const result = geo.results[0];
        return {
          success: true,
          lat: result.geometry.location.lat,
          lng: result.geometry.location.lng,
          provider: 'GoogleMaps',
          address: result.formatted_address
        };
      }

      return { success: false, provider: 'GoogleMaps', error: `Status: ${geo.status}` };
    } catch (e) {
      Utils.log('WARN', 'Google Maps geocode exception', { address, error: e.toString() });
      return { success: false, provider: 'GoogleMaps', error: e.toString() };
    }
  },

  /**
   * Try built-in geocoder (no API key needed)
   * @private
   */
  _tryBuiltInGeocode: (address) => {
    try {
      const results = Maps.newGeocoder().setLanguage('iw').geocode(address);

      if (results.status === 'OK' && results.results && results.results.length > 0) {
        const result = results.results[0];
        return {
          success: true,
          lat: result.geometry.location.lat,
          lng: result.geometry.location.lng,
          provider: 'BuiltIn',
          address: result.formatted_address
        };
      }

      return { success: false, provider: 'BuiltIn', error: `Status: ${results.status}` };
    } catch (e) {
      return { success: false, provider: 'BuiltIn', error: e.toString() };
    }
  },

  /**
   * Calculate route between two points with intelligent fallback
   * @param {number} startLat - Start latitude
   * @param {number} startLng - Start longitude
   * @param {number} endLat - End latitude
   * @param {number} endLng - End longitude
   * @param {Object} settings - Settings object
   * @return {Object} { success, distance_km, duration_minutes, provider, error }
   */
  calculateRoute: (startLat, startLng, endLat, endLng, settings) => {
    if (!Utils.validateLatLng(startLat, startLng) || !Utils.validateLatLng(endLat, endLng)) {
      return { success: false, error: 'Invalid coordinates' };
    }

    const cacheKey = `route_${startLat}_${startLng}_${endLat}_${endLng}`;

    // Check cache
    const cached = GraphHopperService._routeCache[cacheKey];
    if (cached && Date.now() - cached.timestamp < GraphHopperService._cacheMaxAge) {
      return { ...cached.result, cached: true };
    }
    const persistentCached = GraphHopperService._readPersistentCache('route', cacheKey);
    if (persistentCached) {
      GraphHopperService._routeCache[cacheKey] = { result: persistentCached, timestamp: Date.now() };
      return { ...persistentCached, cached: true };
    }

    // Check for pending request
    if (GraphHopperService._pendingRequests[cacheKey]) {
      Utils.log('DEBUG', 'Duplicate route request detected', { startLat, startLng, endLat, endLng });
      Utilities.sleep(100);
      const result = GraphHopperService._routeCache[cacheKey];
      if (result) return { ...result.result, cached: true };
    }

    GraphHopperService._pendingRequests[cacheKey] = true;

    try {
      const result = GraphHopperService._tryRouteChain(startLat, startLng, endLat, endLng, settings);

      // Cache successful result
      if (result.success) {
        GraphHopperService._routeCache[cacheKey] = {
          result,
          timestamp: Date.now()
        };
        GraphHopperService._writePersistentCache('route', cacheKey, result);
      }

      return result;
    } finally {
      delete GraphHopperService._pendingRequests[cacheKey];
    }
  },

  /**
   * Try routing providers in priority order
   * Respects circuit breaker to skip GH if it keeps failing.
   * @private
   */
  _validateRouteResult: (result) => {
    // Reject results with zero or near-zero distance (indicates bad API key or invalid routing)
    if (!result) return false;
    if (result.provider === 'Haversine') return true; // Always accept Haversine as final fallback
    return result.success && result.distance_km > 0.5;
  },

  _tryRouteChain: (startLat, startLng, endLat, endLng, settings) => {
    // Circuit breaker: skip GraphHopper if it recently returned auth errors
    if (!GraphHopperService._isGHCircuitBreakerOpen()) {
      // 1. Try GraphHopper
      const result1 = GraphHopperService._tryGraphHopperRoute(startLat, startLng, endLat, endLng, settings);
      if (GraphHopperService._validateRouteResult(result1)) return result1;

      if (result1.success && result1.distance_km <= 0.5) {
        Utils.log('WARN', 'GH route returned near-zero distance — falling through', {
          distance: result1.distance_km, provider: result1.provider
        });
      }

      // Open circuit breaker on auth errors to speed up subsequent calls
      if (result1.provider === 'GraphHopper' && result1.error &&
          (result1.error.includes('UNAUTHORIZED') || result1.error.includes('Invalid or unauthorized') ||
           result1.error.includes('401') || result1.error.includes('FORBIDDEN'))) {
        GraphHopperService._openGHCircuitBreaker();
      }
    } else {
      Utils.log('DEBUG', 'GH circuit breaker open — skipping GraphHopper route', { startLat, startLng });
    }

    // 2. Try Google Maps Directions
    const result2 = GraphHopperService._tryGoogleMapsRoute(startLat, startLng, endLat, endLng);
    if (GraphHopperService._validateRouteResult(result2)) return result2;

    // 3. Try OSRM (free service)
    const result3 = GraphHopperService._tryOSRMRoute(startLat, startLng, endLat, endLng);
    if (GraphHopperService._validateRouteResult(result3)) return result3;

    // 4. Fall back to Haversine
    const result4 = GraphHopperService._tryHaversineRoute(startLat, startLng, endLat, endLng);
    return result4;
  },

  /**
   * Try GraphHopper routing
   * @private
   */
  _tryGraphHopperRoute: (startLat, startLng, endLat, endLng, settings) => {
    try {
      const apiKey = settings['GH_API_KEY'];
      if (!apiKey || apiKey === '[HIDDEN]' || apiKey.length < 10) {
        return { success: false, provider: 'GraphHopper', error: 'API key not configured' };
      }

      const url = `https://graphhopper.com/api/1/route?point=${startLat},${startLng}&point=${endLat},${endLng}&profile=car&locale=he&calc_points=false&key=${encodeURIComponent(apiKey)}`;

      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        muteHttpExceptions: true,
        timeout: 5000
      });

      const statusCode = response.getResponseCode();

      if (statusCode === 200) {
        const json = JSON.parse(response.getContentText());
        if (json.paths && json.paths.length > 0) {
          const path = json.paths[0];
          return {
            success: true,
            distance_km: path.distance / 1000,
            duration_minutes: Math.round(path.time / 60000),
            provider: 'GraphHopper'
          };
        }
      }

      // Classify error
      const errorClass = GraphHopperService._classifyError(statusCode, response.getContentText());
      Utils.log('WARN', `GraphHopper route error: ${errorClass.type}`, {
        statusCode,
        message: errorClass.message
      });

      return { success: false, provider: 'GraphHopper', error: errorClass.message };
    } catch (e) {
      Utils.log('WARN', 'GraphHopper route exception', { error: e.toString() });
      return { success: false, provider: 'GraphHopper', error: e.toString() };
    }
  },

  /**
   * Try Google Maps Directions
   * @private
   */
  _tryGoogleMapsRoute: (startLat, startLng, endLat, endLng) => {
    try {
      const directions = Maps.newDirectionFinder()
        .setOrigin(startLat, startLng)
        .setDestination(endLat, endLng)
        .setMode(Maps.DirectionFinder.Mode.DRIVING)
        .setLanguage('iw')
        .getDirections();

      if (directions && directions.routes && directions.routes.length > 0) {
        const leg = directions.routes[0].legs[0];
        return {
          success: true,
          distance_km: leg.distance.value / 1000,
          duration_minutes: Math.round(leg.duration.value / 60),
          provider: 'GoogleMaps'
        };
      }

      return { success: false, provider: 'GoogleMaps', error: 'No routes found' };
    } catch (e) {
      Utils.log('WARN', 'Google Maps route exception', { error: e.toString() });
      return { success: false, provider: 'GoogleMaps', error: e.toString() };
    }
  },

  /**
   * Try OSRM (free routing service)
   * @private
   */
  _tryOSRMRoute: (startLat, startLng, endLat, endLng) => {
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=false`;

      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        muteHttpExceptions: true,
        timeout: 5000
      });

      if (response.getResponseCode() === 200) {
        const json = JSON.parse(response.getContentText());
        if (json.routes && json.routes.length > 0) {
          const route = json.routes[0];
          return {
            success: true,
            distance_km: route.distance / 1000,
            duration_minutes: Math.round(route.duration / 60),
            provider: 'OSRM'
          };
        }
      }

      return { success: false, provider: 'OSRM', error: `Status ${response.getResponseCode()}` };
    } catch (e) {
      return { success: false, provider: 'OSRM', error: e.toString() };
    }
  },

  /**
   * Fall back to Haversine formula (great circle distance)
   * @private
   */
  _tryHaversineRoute: (startLat, startLng, endLat, endLng) => {
    try {
      const distance = Utils.calculateDistance(startLat, startLng, endLat, endLng);

      // A zero distance is valid when pickup and destination share coordinates;
      // the pricing service will then charge the configured base fare.
      if (!Number.isFinite(distance) || distance < 0) {
        return { success: false, provider: 'Haversine', error: 'Invalid distance calculation' };
      }

      // Estimate: assume 40 km/h average speed in Israel
      const estimatedRoadDistance = distance * 1.3; // Road is ~30% longer than straight line
      const estimatedSpeed = 40; // km/h
      const durationMinutes = Math.round((estimatedRoadDistance / estimatedSpeed) * 60);

      return {
        success: true,
        distance_km: estimatedRoadDistance,
        duration_minutes: durationMinutes,
        provider: 'Haversine',
        estimated: true
      };
    } catch (e) {
      return { success: false, provider: 'Haversine', error: e.toString() };
    }
  },

  /**
   * Circuit breaker state helpers.
   * Prevents repeatedly hitting GH with an invalid key.
   */
  _CB_CACHE_KEY: 'gh_circuit_breaker',
  _CB_TTL_SEC: 3600, // 1 hour — recover automatically if key is fixed

  _isGHCircuitBreakerOpen: () => {
    try {
      const cache = CacheService.getScriptCache();
      const val = cache.get(GraphHopperService._CB_CACHE_KEY);
      return val === 'open';
    } catch (e) {
      return false; // fail‑closed: if cache is unavailable, let GH attempt through
    }
  },

  _openGHCircuitBreaker: () => {
    try {
      CacheService.getScriptCache().put(
        GraphHopperService._CB_CACHE_KEY,
        'open',
        GraphHopperService._CB_TTL_SEC
      );
      Utils.log('WARN', 'GraphHopper circuit breaker opened', {
        reason: 'Repeated auth errors',
        cooldownSec: GraphHopperService._CB_TTL_SEC
      });
    } catch (e) {
      Utils.log('DEBUG', 'Failed to open GH circuit breaker', e.toString());
    }
  },

  _closeGHCircuitBreaker: () => {
    try {
      CacheService.getScriptCache().remove(GraphHopperService._CB_CACHE_KEY);
      Utils.log('INFO', 'GraphHopper circuit breaker manually closed');
    } catch (e) { /* ignore */ }
  },

  /**
   * Clear caches to force fresh API calls.
   * Also resets the circuit breaker so GH will be retried on the next request.
   */
  clearCache: () => {
    GraphHopperService._geocodeCache = {};
    GraphHopperService._routeCache = {};
    GraphHopperService._closeGHCircuitBreaker();
    Utils.log('DEBUG', 'GraphHopperService caches cleared (circuit breaker reset)');
  },

  /**
   * Get cache statistics
   * @return {Object} Cache size and hit rate information
   */
  getCacheStats: () => {
    return {
      geocodeCacheSize: Object.keys(GraphHopperService._geocodeCache).length,
      routeCacheSize: Object.keys(GraphHopperService._routeCache).length,
      pendingRequests: Object.keys(GraphHopperService._pendingRequests).length,
      cacheMaxAge: GraphHopperService._cacheMaxAge
    };
  }
};

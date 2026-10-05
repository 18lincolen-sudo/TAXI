/**
 * Pricing Service
 * Calculates ride prices with Google Maps/GraphHopper integration
 * 
 * Dependencies: Utils.gs, Config.gs (Schema)
 */

const PricingService = {
  _normalizeCity: (value) => String(value || '')
    .trim()
    .replace(/[\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase(),

  // A station-defined fallback fare. It applies in both directions.
  // The sheet remains empty until the station enters approved prices.
  _findFixedFare: (originCity, destinationCity) => {
    const origin = PricingService._normalizeCity(originCity);
    const destination = PricingService._normalizeCity(destinationCity);
    if (!origin || !destination) return null;

    const sheet = Utils.getSS().getSheetByName(Schema.Sheets.FIXED_PRICES);
    if (!sheet || sheet.getLastRow() < 2) return null;

    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const indexOf = (name) => headers.indexOf(name);
    const originIndex = indexOf('origin_city');
    const destinationIndex = indexOf('destination_city');
    const priceIndex = indexOf('price');
    if (originIndex < 0 || destinationIndex < 0 || priceIndex < 0) return null;

    const durationIndex = indexOf('duration_minutes');
    const activeIndex = indexOf('active');
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
    for (const row of rows) {
      const price = Number(row[priceIndex]);
      const activeValue = activeIndex < 0 ? '' : String(row[activeIndex] || '').trim();
      const isActive = !activeValue || /^(true|yes|1|כן)$/i.test(activeValue);
      if (!isActive || !Number.isFinite(price) || price <= 0) continue;

      const rowOrigin = PricingService._normalizeCity(row[originIndex]);
      const rowDestination = PricingService._normalizeCity(row[destinationIndex]);
      if ((rowOrigin === origin && rowDestination === destination) ||
          (rowOrigin === destination && rowDestination === origin)) {
        const duration = durationIndex < 0 ? 0 : Number(row[durationIndex]);
        return {
          price: Math.round(price),
          durationMinutes: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null
        };
      }
    }
    return null;
  },

  searchAddress: (payload, settings) => {
    const query = String(payload.q || '').trim();
    if (query.length < 2) return Utils.json({ ok: true, data: [] });
    
    const sanitized = query.replace(/[<>\"']/g, '').substring(0, 200);
    const cache = CacheService.getScriptCache();
    // Cache Key with version to bypass stale empty results
    const cacheKey = `search_v3_${Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, sanitized))}`;
    
    const cached = cache.get(cacheKey);
    if (cached && !payload.force) return Utils.json({ ok: true, data: JSON.parse(cached), cached: true });

    Utils.log("DEBUG", "Live Address Search", { query: sanitized });

    try {
      // 1. Try GraphHopper Geocode (if key exists)
      const ghKey = settings['GH_API_KEY'];
      const isPlaceholder = !ghKey || ghKey === '[HIDDEN]' || ghKey === '[SECURELY_STORED_IN_PROPS]';
      if (!isPlaceholder && ghKey.length > 5) {
          try {
              const url = `https://graphhopper.com/api/1/geocode?q=${encodeURIComponent(sanitized)}&locale=he&limit=5&key=${encodeURIComponent(ghKey)}`;
              const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
              if (resp.getResponseCode() === 200) {
                  const json = JSON.parse(resp.getContentText());
                  if (json.hits && json.hits.length > 0) {
                      const mapped = json.hits.map(h => ({
                          display_name: h.name + (h.city ? `, ${h.city}` : '') + (h.street ? ` ${h.street}` : ''),
                          name: h.name,
                          full_address: h.name + (h.city ? `, ${h.city}` : ''),
                          lat: h.point.lat,
                          lng: h.point.lng
                      }));
                      cache.put(cacheKey, JSON.stringify(mapped), 21600 * 4);
                      return Utils.json({ ok: true, data: mapped, provider: "GraphHopper" });
                  }
              } else {
                  Utils.log("WARN", "GH Search Error", { code: resp.getResponseCode(), body: resp.getContentText().substring(0, 100) });
              }
          } catch (e) { Utils.log("ERROR", "GH Search Exception", e.toString()); }
      }

      // 2. Try Google Places Autocomplete (if key exists)
      const googleKey = settings['GOOGLE_MAPS_API_KEY'];
      if (googleKey && googleKey.length > 5 && googleKey !== 'AIzaSy...') {
           try {
               const encodedQuery = encodeURIComponent(query);
               const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodedQuery}&key=${googleKey}&language=he&components=country:il`;
               
               const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
               if (resp.getResponseCode() === 200) {
                    const json = JSON.parse(resp.getContentText());
                    if (json.predictions && json.predictions.length > 0) {
                        const mapped = json.predictions.map(p => ({
                            display_name: p.description,
                            name: p.structured_formatting.main_text,
                            full_address: p.description,
                            place_id: p.place_id
                        }));
                        
                        cache.put(cacheKey, JSON.stringify(mapped), 21600 * 4);
                        return Utils.json({ ok: true, data: mapped, provider: "GooglePlaces" });
                    } else if (json.status !== 'OK' && json.status !== 'ZERO_RESULTS') {
                        Utils.log("WARN", "Google Places Search Status", { status: json.status, msg: json.error_message });
                    }
               }
           } catch (e) { Utils.log("ERROR", "Google Places Search Exception", e.toString()); }
      }

      // 3. Last Resort: Built-in Geocoder
      Utils.log("DEBUG", "Falling back to Built-in Geocoder", { query: sanitized });
      const results = Maps.newGeocoder().setLanguage('iw').geocode(sanitized);
      if (results.status === 'OK') {
        const mapped = results.results.slice(0, 5).map(r => ({
          display_name: r.formatted_address,
          name: r.formatted_address.split(',')[0],
          full_address: r.formatted_address,
          lat: r.geometry.location.lat,
          lng: r.geometry.location.lng
        }));
        cache.put(cacheKey, JSON.stringify(mapped), 21600 * 4); 
        return Utils.json({ ok: true, data: mapped, provider: "GoogleGeocoder" });
      }
      
      Utils.log("WARN", "No address results found", { query: sanitized, status: results.status });
      return Utils.json({ ok: true, data: [] });
    } catch (e) {
      Utils.log("ERROR", "searchAddress Critical Failure", e.toString());
      return Utils.error('שגיאה בחיפוש כתובת: ' + e.toString());
    }
  },


  calculate: (payload, settings) => {
    let { 
        pickupAddress, pickupExactAddress, 
        destinationAddress, destinationExactAddress, 
        pickupLat, pickupLng, destLat, destLng 
    } = payload;
    
    // COMPREHENSIVE FIX: Construct Full Address for Geocoding
    // We treat 'pickupAddress' as the City/Region (from locations.ts)
    // We treat 'pickupExactAddress' as the Street/Number
    
    const fullPickup = [pickupAddress, pickupExactAddress].filter(x => x && x.trim()).join(', ');
    const fullDest = [destinationAddress, destinationExactAddress].filter(x => x && x.trim()).join(', ');
    
    let distanceKm = 0;
    let durationStr = "לא ידוע";
    let start = null, end = null;
    let geocodeMethod = "None";
    let routingMethod = "None";
    let fixedFare = null;
    
    try {
        // Use coordinates if provided
        if (pickupLat && pickupLng) {
            start = { lat: pickupLat, lng: pickupLng };
            geocodeMethod = "Coordinates (Payload)";
        } else if (fullPickup) {
            const pickupGeo = GraphHopperService.geocode(fullPickup, settings);
            if (pickupGeo.success) {
                start = { lat: pickupGeo.lat, lng: pickupGeo.lng };
                geocodeMethod = pickupGeo.provider;
            }
        }
        
        if (destLat && destLng) {
            end = { lat: destLat, lng: destLng };
        } else if (fullDest) {
            const destGeo = GraphHopperService.geocode(fullDest, settings);
            if (destGeo.success) {
                end = { lat: destGeo.lat, lng: destGeo.lng };
                geocodeMethod = destGeo.provider;
            }
        }

        if (!start || !end) {
            Utils.log("ERROR", "Geocoding Failed completely", { 
                startFound: !!start, 
                endFound: !!end, 
                pickup: fullPickup, 
                dest: fullDest 
            });
            return Utils.error("לא הצלחנו לאתר את אחת הכתובות. נא וודא שהכתובות הוזנו נכון.");
        }
        
        Utils.log("INFO", "Pricing: Geocoding Step", { pickup: fullPickup, dest: fullDest, geocodeMethod });
    } catch (e) {
        Utils.log("ERROR", "Geocoding failure in calculation", e.toString());
        return Utils.error("שגיאה בתהליך איתור המיקום.");
    }
    
    // Calculate route with intelligent fallback
    if (start && end) {
        const routeResult = GraphHopperService.calculateRoute(
            start.lat, start.lng, end.lat, end.lng, settings
        );
        
        if (routeResult.success && !routeResult.estimated && routeResult.provider !== 'Haversine') {
            distanceKm = routeResult.distance_km;
            const minutes = routeResult.duration_minutes;
            durationStr = routeResult.estimated ? 
                `~${minutes} דקות (אומדן)` : 
                `${minutes} דקות`;
            routingMethod = routeResult.provider;
        } else {
            fixedFare = PricingService._findFixedFare(pickupAddress, destinationAddress);
            if (fixedFare) {
                routingMethod = 'FixedPriceList';
                durationStr = fixedFare.durationMinutes ? `${fixedFare.durationMinutes} דקות` : 'לפי מחירון התחנה';
                Utils.log("WARN", "Route unavailable; fixed fare used", {
                    provider: routeResult.provider || 'none', pickupAddress, destinationAddress, fixedFare
                });
            } else {
                Utils.log("WARN", "Route calculation failed and no fixed fare matched", { 
                    error: routeResult.error,
                    provider: routeResult.provider || 'none', pickupAddress, destinationAddress
                });
                return Utils.error("לא ניתן לחשב כרגע את מרחק הנסיעה, ואין מחיר קבוע לזוג הערים שנבחר. נסו שוב או עדכנו מחירון תחנה.");
            }
        }
    }


    const basePrice = (settings['BASE_PRICE'] !== undefined) ? parseFloat(settings['BASE_PRICE']) : 15;
    const perKm = (settings['PRICE_PER_KM'] !== undefined) ? parseFloat(settings['PRICE_PER_KM']) : 4;
    
    // [SANITY CHECK] Detect astronomical settings (e.g. 40 instead of 4)
    if (perKm > 20) {
        Utils.log("ERROR", "SUSPECTED TYPO IN PRICE_PER_KM", { value: perKm, msg: "Distance calculation will be extremely high!" });
    }
    if (basePrice > 200) {
        Utils.log("ERROR", "SUSPECTED TYPO IN BASE_PRICE", { value: basePrice });
    }

    let price = fixedFare ? fixedFare.price : basePrice + (distanceKm * perKm);

    // PEAK HOUR CALCULATION
    // Use pickup datetime if available, otherwise now
    let calcTime = new Date();
    if (payload.pickupDate && payload.pickupTime) {
       const pickupDateArr = (payload.pickupDate || "").split(/[/-]/);
       const pickupTimeArr = (payload.pickupTime || "").split(':');
       if (pickupDateArr.length === 3 && pickupTimeArr.length >= 2) {
          const [p1, p2, p3] = pickupDateArr.map(Number);
          const [h, m] = pickupTimeArr.map(Number);
          // Assuming YYYY-MM-DD or DD-MM-YYYY detection based on >1900
          if (p1 > 1900) calcTime = new Date(p1, p2 - 1, p3, h, m);
          else calcTime = new Date(p3, p2 - 1, p1, h, m);
       }
    }
    
    // DEBUG LOG
    Utils.log("DEBUG", "PriceCalc Details", { 
        dist: distanceKm, 
        base: basePrice, 
        perKm, 
        rawPrice: price, // Final calculated price before peak
        isGh: !!(settings['GH_API_KEY']),
        geocodeMethod,
        routingMethod,
        startCoords: start ? "FOUND" : "MISSING",
        endCoords: end ? "FOUND" : "MISSING",
        durationStr,
        inputPickup: fullPickup,
        inputDest: fullDest
    });
    
    const timeStr = Utilities.formatDate(calcTime, settings['TIMEZONE'] || "Asia/Jerusalem", "HH:mm");
    
    const isPeak = (s, e) => {
        if (!s || !e) return false;
        return (s <= e) ? (timeStr >= s && timeStr <= e) : (timeStr >= s || timeStr <= e);
    };

    let multiplier = 1.0;
    if (!fixedFare) {
      if (isPeak(settings['PEAK_MORNING_START'], settings['PEAK_MORNING_END'])) multiplier = (settings['PEAK_MORNING_MULTIPLIER'] !== undefined) ? parseFloat(settings['PEAK_MORNING_MULTIPLIER']) : 1.0;
      else if (isPeak(settings['PEAK_EVENING_START'], settings['PEAK_EVENING_END'])) multiplier = (settings['PEAK_EVENING_MULTIPLIER'] !== undefined) ? parseFloat(settings['PEAK_EVENING_MULTIPLIER']) : 1.0;
      else if (isPeak(settings['PEAK_NIGHT_START'], settings['PEAK_NIGHT_END'])) multiplier = (settings['PEAK_NIGHT_MULTIPLIER'] !== undefined) ? parseFloat(settings['PEAK_NIGHT_MULTIPLIER']) : 1.0;
    }

    return Utils.json({
      ok: true,
      data: {
        price: Math.round(price * multiplier),
        distanceKm: parseFloat(distanceKm.toFixed(1)),
        duration: durationStr,
        multiplier,
        pricingSource: fixedFare ? 'fixed_price_list' : 'route',
        fallbackWarning: fixedFare ? 'חישוב המסלול אינו זמין. המחיר מוצג לפי מחירון התחנה.' : ''
      }
    });
  }
};

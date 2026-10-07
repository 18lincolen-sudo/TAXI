/**
 * Driver Service
 * Driver management, registration, location updates, portal data
 * 
 * Dependencies: Utils.gs, Config.gs, OrderService (circular - needs init)
 */
const DriverService = {
  getAll: (payload = {}) => {
      const offset = parseInt(payload.offset) || 0;
      const limit = Math.min(parseInt(payload.limit) || 50, 100);

      const allDrivers = Utils.getData('Drivers');
      // Performance: Fetch only necessary columns for stats calculation
      const allOrders = Utils.getLiteData('Orders', ['driver_id', 'status', 'price']);
      
      // [FIX] Calculate stats on the fly from Orders
      const statsMap = {};
      allOrders.forEach(o => {
          if (!o.driver_id) return;
          const did = String(o.driver_id).trim();
          if (!statsMap[did]) statsMap[did] = { rides: 0, revenue: 0 };
          
          const status = Utils.normalizeStatus(o.status);
          if (status === 'completed' || status === 'paid') {
              statsMap[did].rides++;
              // Extract numeric price
              const price = Utils.parsePrice(o.price);
              statsMap[did].revenue += price;
          }
      });
      
      Utils.log("DEBUG", "DriverService: Stats calculated", { 
          totalOrders: allOrders.length, 
          statsEntries: Object.keys(statsMap).length,
          statsSample: JSON.stringify(statsMap).substring(0, 500)
      });

      const activeDrivers = allDrivers
          .filter(d => d.status !== DriverStatus.DELETED)
          .map(d => {
              const did = String(d.driver_id || d.driverId || "").trim();
              const today = statsMap[did] || { rides: 0, revenue: 0 };
              
              return {
                ...d,
                today_rides: today.rides,
                today_revenue: today.revenue,
                total_rides: parseInt(d.total_rides || 0) || today.rides, // Fallback to today if none stored
                total_revenue: parseFloat(d.total_revenue || 0) || today.revenue
              };
          });

      // Sort by Revenue Descending
      activeDrivers.sort((a, b) => b.total_revenue - a.total_revenue);

      const items = activeDrivers.slice(offset, offset + limit);

      return Utils.json({ 
        ok: true, 
        data: { 
          items,
          total: activeDrivers.length,
          hasMore: offset + limit < activeDrivers.length
        } 
      });
  },
  
  getOne: (id) => {
    const driversMap = Utils.getDataMap('Drivers', 'driver_id');
    const d = driversMap.get(id);
    if (!d || d.status === DriverStatus.DELETED) return Utils.json({ ok: false, error: 'Not found' });
    return Utils.json({ ok: true, data: d });
  },

  register: (payload, initialStatus) => {
    // SECURITY: Ensure we have a column for the session secret
    Utils.ensureHeaders('Drivers', ['session_secret']);

    // Phase 1: Input Validation
    const validation = ValidationService.validate(payload, 'driver');
    if (!validation.valid) {
        return Utils.json({ ok: false, error: 'Validation failed', errors: validation.errors });
    }

    // Use Map-based lookup to avoid scanning sheets repeatedly
    const safePhone = Utils.normalizePhone(payload.phone);
    const driversMap = Utils.getDataMap('Drivers', 'phone', { transformKey: k => Utils.normalizePhone(k) });
    if (driversMap.get(safePhone)) {
        return Utils.json({ 
            ok: false, 
            error: 'DRIVER_ALREADY_REGISTERED', 
            message: 'נהג זה כבר רשום במערכת. אנא היכנס במקום להירשם.' 
        });
    }


    // Check again under the lock so concurrent registration requests cannot
    // create two records for the same normalized phone number.
    try {
      return Utils.withLock(30000, () => {
        let sheet = Utils.getSS().getSheetByName('Drivers');
        if (!sheet) {
            Utils.log("WARN", "Drivers sheet missing in register. Calling setupSystem.", {});
            setupSystem();
            sheet = Utils.getSS().getSheetByName('Drivers');
            if (!sheet) return Utils.json({ ok: false, error: 'System Error: Drivers DB missing' });
        }

        const freshDrivers = Utils.getData('Drivers', true);
        const existingDriver = freshDrivers.find(driver =>
          Utils.normalizePhone(driver.phone) === safePhone
        );
        if (existingDriver) {
          return Utils.json({
            ok: false,
            error: 'DRIVER_ALREADY_REGISTERED',
            message: 'Driver already registered'
          });
        }
        
        const headers = sheet.getDataRange().getValues()[0].map(Utils.normalizeHeader);
        const sheetPhone = Utils.formatPhoneForSheet(payload.phone);

        // [ATOMIC FIX] Use ScriptProperties for robust ID generation
        const scriptProps = PropertiesService.getScriptProperties();
        let lastDrvId = parseInt(scriptProps.getProperty('LAST_DRIVER_ID') || '1000');
        const newIdNum = lastDrvId + 1;
        const newId = `DRV-${newIdNum}`;
        scriptProps.setProperty('LAST_DRIVER_ID', String(newIdNum));
        const sessionSecret = Utils.generateSalt(16); // Secure Random Secret

        // Dynamically build row to match headers
        const row = new Array(headers.length).fill('');
        
        // Helper to set value by header name
        const setVal = (h, val) => {
            const idx = headers.indexOf(Utils.normalizeHeader(h));
            if (idx > -1) row[idx] = val;
        };

        setVal('driver_id', newId);
        setVal('driver_name', Utils.sanitize(payload.driver_name || payload.driverName));
        setVal('phone', sheetPhone);
        setVal('telegram_id', payload.telegram_id || payload.telegramId || '');
        setVal('status', initialStatus);
        setVal('service_area', Utils.sanitize(payload.service_area || payload.serviceArea));
        setVal('license_number', Utils.sanitize(payload.license_number || payload.licenseNumber));
        setVal('taxi_plate_number', Utils.sanitize(payload.taxi_plate_number || payload.taxiPlateNumber));
        setVal('total_rides', 0);
        setVal('created_at', Utils.now());
        setVal('telegram_username', payload.telegram_username || payload.telegramUsername || '');
        setVal('updated_at', Utils.now());
        setVal('average_rating', 5.0);
        setVal('total_revenue', 0);
        setVal('session_secret', sessionSecret);

        // Google Profile Fields
        if (payload.google_id) setVal('google_id', payload.google_id);
        if (payload.email) setVal('email', payload.email);
        if (payload.given_name) setVal('given_name', payload.given_name);
        if (payload.family_name) setVal('family_name', payload.family_name);
        if (payload.profile_picture) setVal('profile_picture', payload.profile_picture);
        if (payload.email_verified !== undefined) setVal('email_verified', payload.email_verified);

        if (!Utils.appendRowWithRetry(sheet, row)) {
          return Utils.json({ ok: false, error: 'DB Write Failed' });
        }

        Utils.log('AUDIT', 'DriverRegistered', { driverId: newId, driverName: payload.driverName, phone: safePhone, status: initialStatus });

        return Utils.json({ 
          ok: true, 
          data: { 
            driver_id: newId, 
            driver_name: payload.driverName, 
            phone: safePhone, 
            telegram_id: payload.telegramId || '', 
            token: `drv_${newId}_${sessionSecret}` 
          } 
        });
      });
    } catch (e) {
      return Utils.json({ ok: false, error: 'Registration Busy: ' + e.toString() });
    }
  },

  /**
   * login: Authenticates a driver by phone and returns a session token
   * Used by AuthService.verifyOTP and direct login flows
   */
  // [FIX #20] Added rate limiting to prevent brute force attacks
  login: (phone) => {
    if (!phone) return Utils.error('Missing phone number');
    const safePhone = Utils.normalizePhone(phone);
    
    // Rate limiting: max 5 attempts per phone per 60 seconds
    const cache = CacheService.getScriptCache();
    const rateKey = `login_rate_${safePhone}`;
    const attemptCount = parseInt(cache.get(rateKey) || '0');
    if (attemptCount >= 5) {
      Utils.log('WARN', 'Login rate limit hit', { phone: safePhone });
      return Utils.json({ ok: false, error: 'נסיונות התחברות רבים מדי. אנא נסה שוב בעוד דקה.' });
    }
    cache.put(rateKey, String(attemptCount + 1), 60);
    
    // Login is an authorization boundary; bypass the short-lived sheet cache
    // so a newly registered or corrected phone is recognized immediately.
    const driver = Utils.getData('Drivers', true).find(item =>
      Utils.normalizePhone(item.phone) === safePhone
    );
    
    if (!driver) return Utils.json({ ok: false, error: 'DRIVER_NOT_FOUND', message: 'נהג לא נמצא במערכת' });
    if (String(driver.status || '').trim().toLowerCase() !== String(DriverStatus.ACTIVE).toLowerCase()) return Utils.error('חשבון הנהג חסום או ממתין לאישור');
    
    // Ensure session_secret exists
    let secret = driver.session_secret;
    if (!secret || secret === '[HIDDEN]') {
        secret = Utils.generateSalt(16);
        // Save back to sheet
        DriverService.updateProfile({ 
            driver_id: driver.driver_id, 
            updates: { session_secret: secret } 
        });
    }
    
    const token = `drv_${driver.driver_id}_${secret}`;
    
    // Strip sensitive fields before sending to client
    const safeData = Object.assign({}, driver);
    delete safeData.session_secret;
    
    return Utils.json({ 
        ok: true, 
        data: { 
            ...safeData,
            token: token
        } 
    });
  },

  registerAndAssign: (payload, settings) => {
    const hasValue = (keys) => keys.some(k => String(payload[k] || '').trim());
    if (!hasValue(['driver_name', 'driverName']) || !payload.phone ||
        !hasValue(['service_area', 'serviceArea']) || !hasValue(['license_number', 'licenseNumber']) ||
        !hasValue(['taxi_plate_number', 'taxiPlateNumber'])) {
      return Utils.error('Registration details are incomplete', 400);
    }

    // 1. Register with ACTIVE status
    const regRes = JSON.parse(DriverService.register(payload, DriverStatus.ACTIVE).getContent());
    
    let driverObj = null;
    let wasAlreadyRegistered = false;

    if (regRes.ok) {
        driverObj = regRes.data;
    } else if (regRes.error === 'DRIVER_ALREADY_REGISTERED' || regRes.error === 'Driver already registered') {
      wasAlreadyRegistered = true;
      const digits = Utils.normalizePhone(payload.phone);
      driverObj = Utils.getData('Drivers', true).find(driver =>
        Utils.normalizePhone(driver.phone) === digits
      ) || null;
    } else {
        return Utils.json(regRes);
    }

    if (!driverObj) return Utils.json({ ok: false, error: 'Driver lookup failed after reg' });

    // Guard: Check if soft deleted or blocked
    if (driverObj.status === DriverStatus.DELETED || driverObj.status === DriverStatus.BLOCKED) {
      return Utils.json({ ok: false, error: 'DRIVER_NOT_ACTIVE' });
    }

    // The invitation flow also serves existing drivers who need to complete or
    // refresh their profile. Persist the submitted driver details and activate
    // eligible existing accounts before assigning this ride. Keep the current
    // session secret so other signed-in devices are not unexpectedly logged out.
    if (wasAlreadyRegistered) {
      const updated = Utils.withLock(15000, () => {
        const sheet = Utils.getSS().getSheetByName('Drivers');
        if (!sheet) return false;
        const rows = sheet.getDataRange().getValues();
        const headers = rows[0].map(Utils.normalizeHeader);
        const idIdx = headers.indexOf('driver_id');
        const phoneIdx = headers.indexOf('phone');
        if (phoneIdx < 0) return false;
        const rowIndex = rows.findIndex((row, index) => index > 0 &&
          Utils.normalizePhone(row[phoneIdx]) === Utils.normalizePhone(payload.phone));
        if (rowIndex < 1 || idIdx < 0) return false;

        const sheetRow = rowIndex + 1;
        const submitted = {
          driver_name: payload.driver_name || payload.driverName,
          service_area: payload.service_area || payload.serviceArea,
          license_number: payload.license_number || payload.licenseNumber,
          taxi_plate_number: payload.taxi_plate_number || payload.taxiPlateNumber
        };
        Object.keys(submitted).forEach(field => {
          const col = headers.indexOf(field);
          const value = submitted[field];
          if (col >= 0 && value !== undefined && value !== null && String(value).trim()) {
            sheet.getRange(sheetRow, col + 1).setValue(Utils.sanitize(String(value).trim()));
          }
        });
        const statusCol = headers.indexOf('status');
        if (statusCol >= 0) sheet.getRange(sheetRow, statusCol + 1).setValue(DriverStatus.ACTIVE);
        const secretCol = headers.indexOf('session_secret');
        if (secretCol >= 0 && (!rows[rowIndex][secretCol] || rows[rowIndex][secretCol] === '[HIDDEN]')) {
          sheet.getRange(sheetRow, secretCol + 1).setValue(Utils.generateSalt(16));
        }
        const updatedAtCol = headers.indexOf('updated_at');
        if (updatedAtCol >= 0) sheet.getRange(sheetRow, updatedAtCol + 1).setValue(Utils.now());
        SpreadsheetApp.flush();
        Utils.clearCache('Drivers');
        Utils.syncFirebaseRow(sheet, sheetRow);
        return true;
      });
      if (!updated) return Utils.json({ ok: false, error: 'DRIVER_PROFILE_UPDATE_FAILED' });
    }

    // Re-read persisted driver data before granting active status or assigning.
    SpreadsheetApp.flush();
    Utils.clearCache('Drivers');
    const targetPhone = Utils.normalizePhone(payload.phone);
    const persisted = Utils.getData('Drivers', true).find(driver =>
      Utils.normalizePhone(driver.phone) === targetPhone
    ) || null;
    if (!persisted || !persisted.driver_id ||
        String(persisted.status || '').toUpperCase() !== String(DriverStatus.ACTIVE).toUpperCase() ||
        !Utils.normalizePhone(persisted.phone)) {
      Utils.log('ERROR', 'DriverRegistrationPersistenceVerificationFailed', {
        found: !!persisted,
        hasDriverId: !!(persisted && persisted.driver_id),
        status: persisted && persisted.status || '',
        phoneMatched: !!(persisted && Utils.normalizePhone(persisted.phone) === targetPhone)
      });
      return Utils.json({ ok: false, error: 'DRIVER_REGISTRATION_NOT_PERSISTED' });
    }
    driverObj = persisted;
    const sessionSecret = driverObj.session_secret || '';
    if (!sessionSecret || sessionSecret === '[HIDDEN]') {
      return Utils.json({ ok: false, error: 'DRIVER_SESSION_NOT_READY' });
    }

    // 2. Direct Assignment
    const oid = payload.orderId || payload.order_id;
    if (oid) {
      // [FIX] Ensure driverObj is normalized to snake_case before assignment 
      // to avoid property name mismatch (camelCase driverId vs snake_case driver_id)
      const normalizedDriver = Utils.toSnakeCase(driverObj);
      const assignment = OrderService.assignDriverToOrder(oid, normalizedDriver, settings);
      try {
        const result = JSON.parse(assignment.getContent());
        if (!result.ok) return Utils.json(result);
        result.data = Object.assign({}, result.data || {}, {
          driver_id: driverObj.driver_id,
          token: `drv_${driverObj.driver_id}_${sessionSecret}`
        });
        return Utils.json(result);
      } catch (e) {
        return assignment;
      }
    }
    
    return Utils.json({ ok: true, data: driverObj });
  },

  updateProfile: (payload) => {
    const driverId = payload.driverId || payload.driver_id;
    const updates = payload.updates;
    if (!driverId || !updates) return Utils.error('Missing required fields');

    return Utils.withLock(10000, () => {
        const sheet = Utils.getSS().getSheetByName('Drivers');
        const data = sheet.getDataRange().getValues();
        const headers = data[0].map(Utils.normalizeHeader);
        const idIdx = headers.indexOf('driver_id');
        
        let rowIndex = -1;
        for(let i=1; i<data.length; i++) {
           if (data[i][idIdx] === driverId) {
               rowIndex = i + 1;
               break;
           }
        }

        if (rowIndex === -1) return Utils.error('Driver not found');

        // Never accept identity, authorization, contact, or account-state fields here.
        // Phone changes have a separate authenticated OTP flow.

        Utils.queueFirebaseRowSync(sheet, rowIndex);

        // Allowlisted profile details only. Phone changes use the verified OTP endpoint below.
        const allowedFields = {
            'driverName': 'driver_name',
            'driver_name': 'driver_name',
            'serviceArea': 'service_area',
            'service_area': 'service_area',
            'licenseNumber': 'license_number',
            'license_number': 'license_number',
            'taxiPlateNumber': 'taxi_plate_number',
            'taxi_plate_number': 'taxi_plate_number',
            'insurance_expiry': 'insurance_expiry',
            'license_expiry': 'license_expiry',
            'car_doc_expiry': 'car_doc_expiry',
            'car_model': 'car_model',
            'car_color': 'car_color'
        };

        let updated = false;
        Object.keys(updates).forEach(key => {
            if (allowedFields[key]) {
                const headerName = allowedFields[key];
                const colIdx = headers.indexOf(Utils.normalizeHeader(headerName));
                if (colIdx > -1) {
                    const raw = updates[key];
                    if (raw === null || typeof raw === 'undefined') return;
                    const val = Utils.sanitize(String(raw).trim());
                    if (/^[=+@]/.test(val)) return;
                    if (headerName === 'taxi_plate_number' && val.length > 30) return;
                    if (headerName === 'license_number' && val.length > 40) return;
                    sheet.getRange(rowIndex, colIdx + 1).setValue(val);
                    updated = true;
                }
            }
        });

        if (updated) {
            Utils.clearCache('Drivers');
            Utils.syncFirebaseRow(sheet, rowIndex);
            return Utils.json({ ok: true });
        } else {
            return Utils.json({ ok: true, message: 'No changes made' });
        }
    });
  },

  changePhoneAfterOtp: (driverId, newPhone) => {
    const phone = Utils.normalizePhone(newPhone);
    if (!driverId || !phone) return Utils.error('Invalid driver or phone');
    return Utils.withLock(10000, () => {
      const sheet = Utils.getSS().getSheetByName('Drivers');
      const values = sheet.getDataRange().getValues();
      const headers = values[0].map(Utils.normalizeHeader);
      const idCol = headers.indexOf('driver_id');
      const phoneCol = headers.indexOf('phone');
      const secretCol = headers.indexOf('session_secret');
      const statusCol = headers.indexOf('status');
      if (idCol < 0 || phoneCol < 0 || secretCol < 0) return Utils.error('Driver phone columns are unavailable');
      let row = -1;
      for (let i = 1; i < values.length; i++) {
        if (String(values[i][idCol]) === String(driverId)) row = i + 1;
        if (String(values[i][idCol]) !== String(driverId) && Utils.normalizePhone(values[i][phoneCol]) === phone) {
          return Utils.error('Phone number is already in use');
        }
      }
      if (row < 0) return Utils.error('Driver not found');
      if (statusCol > -1 && String(values[row - 1][statusCol]) !== DriverStatus.ACTIVE) return Utils.error('Active driver account required');
      const secret = Utils.generateSalt(16);
      sheet.getRange(row, phoneCol + 1).setValue(phone);
      sheet.getRange(row, secretCol + 1).setValue(secret);
      Utils.clearCache('Drivers');
      Utils.syncFirebaseRow(sheet, row);
      return Utils.json({ ok: true, data: { phone, token: `drv_${driverId}_${secret}` } });
    });
  },



  softDelete: (driverId) => {
    const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map(Utils.normalizeHeader);
    const idIdx = headers.indexOf('driver_id');
    const statusIdx = headers.indexOf('status');

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idIdx], driverId)) {
            rowIndex = i + 1;
            break;
        }
    }

    if (rowIndex === -1) return Utils.json({ ok: false, error: 'Driver not found' });

    // Set status to DELETED
    Utils.queueFirebaseRowSync(sheet, rowIndex);
    sheet.getRange(rowIndex, statusIdx + 1).setValue(DriverStatus.DELETED);
    Utils.log("AUDIT", "DriverDeleted", { driverId });
    Utils.clearCache('Drivers');
    Utils.syncFirebaseRow(sheet, rowIndex);

    return Utils.json({ ok: true });
  },

  getPortalData: (token, payload = {}) => {
    if (!token) return Utils.json({ ok: false, error: 'No token' });
    
    // ISSUE-002 FIX: Fully validate the session secret
    const settings = SettingsService.getMap();
    if (!Utils.checkAuth(token, 'driver', settings)) {
      Utils.log('WARN', 'getPortalData: Invalid or expired token', { tokenPrefix: String(token).substring(0, 10) });
      return Utils.json({ ok: false, error: 'Invalid or expired token' });
    }

    // Extract driver_id from validated token (format: drv_DRVID_secret)
    const parts = String(token).split('_');
    const driverId = parts.length > 1 ? parts[1] : null;
    if (!driverId) return Utils.json({ ok: false, error: 'Malformed token' });
    
    const driversMap = Utils.getDataMap('Drivers', 'driver_id');
    const driver = driversMap.get(driverId);
    if (!driver || driver.status === DriverStatus.DELETED) return Utils.json({ ok: false, error: 'Driver not found' });
    
    // MISSING-008 & PERF-002 FIX: Use getLiteData and implement pagination
    const page = Math.max(1, parseInt(payload.page) || 1);
    const limit = Math.min(Math.max(1, parseInt(payload.limit) || 20), 100);
    const offset = (page - 1) * limit;

    const allOrders = Utils.getLiteData('Orders', [
      'order_id', 'driver_id', 'status', 'pickup_address', 'destination_address',
      'price', 'commission', 'driver_profit', 'payment_completed', 'created_at', 'completed_at'
    ]);
    
    const myRides = allOrders.filter(o => Utils.compareIds(o.driver_id, driverId));
    
    // Sort by Date Desc (created_at or completed_at)
    myRides.sort((a, b) => {
      const da = new Date(b.created_at || b.timestamp || 0).getTime();
      const db = new Date(a.created_at || a.timestamp || 0).getTime();
      return da - db;
    });

    const completedRides = myRides.filter(o => Utils.normalizeStatus(o.status) === OrderStatus.COMPLETED);
    const totals = completedRides.reduce((acc, ride) => {
      const gross = Utils.parsePrice(ride.price);
      const commission = Utils.parsePrice(ride.commission);
      const paymentStatus = String(ride.payment_completed || '').toLowerCase().trim();
      const profit = ride.driver_profit !== '' && ride.driver_profit !== null && ride.driver_profit !== undefined
        ? Utils.parsePrice(ride.driver_profit)
        : gross - commission;
      acc.grossRevenue += gross;
      if (paymentStatus === 'true' || paymentStatus === '1' || paymentStatus === 'yes') acc.totalCommission += commission;
      acc.totalEarnings += profit;
      return acc;
    }, { grossRevenue: 0, totalCommission: 0, totalEarnings: 0 });

    const stats = {
      totalRides: completedRides.length,
      totalEarnings: totals.totalEarnings,
      grossRevenue: totals.grossRevenue,
      totalCommission: totals.totalCommission,
      // [FIX BUG-004] Calculate real completion rate instead of hardcoding 100
      completionRate: (() => {
        const completedRides = myRides.filter(o => {
          const s = Utils.normalizeStatus(o.status);
          return s === 'completed' || s === 'paid';
        }).length;
        const cancelledRides = myRides.filter(o => Utils.normalizeStatus(o.status) === 'cancelled').length;
        const totalClosed = completedRides + cancelledRides;
        return totalClosed > 0 ? Math.round((completedRides / totalClosed) * 100) : 100;
      })()
    };

    return Utils.json({
      ok: true,
      data: {
        driver: Utils.toSnakeCase(driver),
        stats,
        recentRides: myRides.slice(offset, offset + limit).map(Utils.toSnakeCase),
        pagination: {
          page,
          limit,
          total: myRides.length,
          hasMore: offset + limit < myRides.length
        }
      }
    });
  },

  getAvailableRides: (token) => {
    if (!token || !Utils.checkAuth(token, 'driver', SettingsService.getMap())) {
      return Utils.error('Unauthorized: valid driver session required', 401);
    }

    const driverId = String(token).split('_')[1] || '';
    const driver = Utils.getDataMap('Drivers', 'driver_id').get(driverId);
    if (!driver || String(driver.status || '').toLowerCase() !== DriverStatus.ACTIVE) {
      return Utils.error('Driver is not active', 403);
    }

    const orders = Utils.getLiteData('Orders', [
      'order_id', 'driver_id', 'status', 'pickup_address', 'destination_address',
      'pickup_datetime', 'pickup_lat', 'pickup_lng', 'destination_lat',
      'destination_lng', 'price', 'passengers', 'luggage', 'payment_method', 'created_at'
    ]);
    const rides = orders
      .filter(order => {
        const status = String(order.status || '').toLowerCase();
        return !order.driver_id && (status === 'pending' || status === 'broadcasted');
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, 100)
      .map(Utils.toSnakeCase);

    return Utils.json({ ok: true, data: { items: rides } });
  },

  updateLocation: (payload) => {
    if (!Utils.validateLatLng(payload.lat, payload.lng)) {
        return Utils.json({ ok: false, error: 'Invalid Coordinates' });
    }

    const driverId = payload.driver_id || payload.driverId;
    const nowMs = Date.now();
    
    // 1. ALWAYS Update Firebase (Real-time & Low Cost)
    Firebase.update(`drivers/${driverId}/location`, {
        lat: payload.lat,
        lng: payload.lng,
        updated_at: Utils.now(),
        timestamp: nowMs
    });

    return Utils.json({ ok: true });
  },

  // [FIX #18] Rewritten with getDataMap instead of scanning all rows
  linkTelegram: (phone, telegramData) => {
    const driversMap = Utils.getDataMap('Drivers', 'phone', { transformKey: k => Utils.normalizePhone(k) });
    const cleanPhone = Utils.normalizePhone(phone);
    const driver = driversMap.get(cleanPhone);
    
    if (!driver) return Utils.json({ ok: false, error: 'Driver not found' });
    
    // Update the sheet row directly using the map's stored row index
    const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
    const data = sheet.getDataRange().getValues();
    const rawHeaders = data[0];
    const headers = rawHeaders.map(Utils.normalizeHeader);
    const tgIdIdx = headers.indexOf('telegramid'); 
    const tgUserIdx = headers.indexOf('telegramusername');
    
    // Find the row to update
    const phoneIdx = headers.indexOf('phone');
    if (phoneIdx === -1) return Utils.json({ ok: false, error: 'System Error: Phone column not found' });
    
    for (let i = 1; i < data.length; i++) {
        if (Utils.normalizePhone(data[i][phoneIdx]) === cleanPhone) {
            Utils.queueFirebaseRowSync(sheet, i + 1);
            if (tgIdIdx > -1) sheet.getRange(i + 1, tgIdIdx + 1).setValue(telegramData.id);
            if (tgUserIdx > -1) sheet.getRange(i + 1, tgUserIdx + 1).setValue(telegramData.username || '');
            Utils.clearCache('Drivers');
            Utils.syncFirebaseRow(sheet, i + 1);
            Utils.log("AUDIT", "Driver Linked Telegram", { phone: cleanPhone, tgId: telegramData.id });
            return Utils.json({ ok: true, driverName: driver.driver_name || driver.driverName });
        }
    }
    return Utils.json({ ok: false, error: 'Driver not found' });
  },

  updateStatus: (driverId, status, location = null) => {
    if (!driverId || !status) return Utils.json({ ok: false, error: 'Missing fields' });

    // ISSUE-004 FIX: Verify fixed status in spreadsheet (e.g., ACTIVE/BLOCKED)
    const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id');
    const driver = driversMap.get(driverId);
    
    if (!driver) return Utils.json({ ok: false, error: 'Driver not found' });
    
    const normalizedStatus = String(status || '').toLowerCase().trim();
    const validOnlineStatuses = ['online', 'offline', 'busy'];
    const validAccountStatuses = [DriverStatus.ACTIVE, DriverStatus.PENDING, DriverStatus.BLOCKED, DriverStatus.DELETED];

    if (validOnlineStatuses.includes(normalizedStatus)) {
      const sheetStatus = String(driver.status || '').toUpperCase();
      if (sheetStatus === 'BLOCKED') {
        return Utils.json({ ok: false, error: 'Account blocked. Contact admin.' });
      }
      if (sheetStatus === 'PENDING') {
        return Utils.json({ ok: false, error: 'Account pending approval.' });
      }

      const presence = {
          status: normalizedStatus,
          last_seen: Utils.now(),
          updated_at: Date.now()
      };
      if (location && Utils.validateLatLng(location.lat, location.lng)) {
        presence.location = {
          lat: Number(location.lat),
          lng: Number(location.lng),
          updated_at: Utils.now(),
          timestamp: Date.now()
        };
        presence.lat = Number(location.lat);
        presence.lng = Number(location.lng);
        presence.last_heartbeat = Date.now();
      }
      Firebase.update(`drivers/${driverId}`, presence);

      return Utils.json({ ok: true });
    }

    if (validAccountStatuses.includes(normalizedStatus)) {
      return Utils.withLock(10000, () => {
        const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
        const data = sheet.getDataRange().getValues();
        const headers = data[0].map(Utils.normalizeHeader);
        const idIdx = headers.indexOf('driver_id');
        const statusIdx = headers.indexOf('status');

        if (idIdx === -1 || statusIdx === -1) {
          return Utils.error('System Error: Missing driver sheet columns');
        }

        for (let i = 1; i < data.length; i++) {
          if (Utils.compareIds(data[i][idIdx], driverId)) {
            Utils.queueFirebaseRowSync(sheet, i + 1);
            sheet.getRange(i + 1, statusIdx + 1).setValue(normalizedStatus);
            Utils.clearCache('Drivers');
            Utils.syncFirebaseRow(sheet, i + 1);
            return Utils.json({ ok: true, message: `Driver status updated to ${normalizedStatus}` });
          }
        }

        return Utils.json({ ok: false, error: 'Driver not found' });
      });
    }

    return Utils.json({ ok: false, error: 'Invalid status' });
  },

  /**
   * Update driver rating based on new feedback
   */
  updateRating: (driverId, newRating) => {
    if (!driverId || isNaN(newRating)) return false;
    
    return Utils.withLock(10000, () => {
        const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
        const data = sheet.getDataRange().getValues();
        const headers = data[0].map(Utils.normalizeHeader);
        const idIdx = headers.indexOf('driver_id');
        const ratingIdx = headers.indexOf('average_rating');
        const countIdx = headers.indexOf('totalratings');

        let rowIndex = -1;
        for (let i = 1; i < data.length; i++) {
            if (Utils.compareIds(data[i][idIdx], driverId)) {
                rowIndex = i + 1;
                break;
            }
        }

        if (rowIndex === -1) return false;

        Utils.queueFirebaseRowSync(sheet, rowIndex);

        const currentRating = parseFloat(data[rowIndex-1][ratingIdx]) || 5.0;
        const currentCount = parseInt(data[rowIndex-1][countIdx]) || 0;
        
        const newCount = currentCount + 1;
        const updatedRating = ((currentRating * currentCount) + newRating) / newCount;

        if (ratingIdx > -1) sheet.getRange(rowIndex, ratingIdx + 1).setValue(updatedRating.toFixed(2));
        if (countIdx > -1) sheet.getRange(rowIndex, countIdx + 1).setValue(newCount);

        Utils.clearCache('Drivers');
        Utils.syncFirebaseRow(sheet, rowIndex);
        return true;
    });
  },

  /**
   * MISSING-006 FIX: Get all drivers pending admin approval
   */
  getPending: () => {
    const allDrivers = Utils.getData(Schema.Sheets.DRIVERS);
    const pending = allDrivers.filter(d => 
      String(d.status || '').toLowerCase() === DriverStatus.PENDING.toLowerCase()
    );
    return Utils.json({ ok: true, data: { items: pending, total: pending.length } });
  },

  /**
   * MISSING-006 FIX: Approve a pending driver (set status to ACTIVE)
   */
  approve: (driverId) => {
    if (!driverId) return Utils.error('Missing driverId');
    return Utils.withLock(10000, () => {
      const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(Utils.normalizeHeader);
      const idIdx = headers.indexOf('driver_id');
      const statusIdx = headers.indexOf('status');

      for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idIdx], driverId)) {
          Utils.queueFirebaseRowSync(sheet, i + 1);
          sheet.getRange(i + 1, statusIdx + 1).setValue(DriverStatus.ACTIVE);
          Utils.clearCache('Drivers');
          Utils.syncFirebaseRow(sheet, i + 1);
          Utils.log('AUDIT', 'DriverApproved', { driverId });
          return Utils.json({ ok: true, message: `Driver ${driverId} approved` });
        }
      }
      return Utils.error('Driver not found');
    });
  },

  /**
   * MISSING-006 FIX: Reject a pending driver (soft-delete with reason)
   */
  reject: (driverId, reason) => {
    if (!driverId) return Utils.error('Missing driverId');
    Utils.log('AUDIT', 'DriverRejected', { driverId, reason: reason || 'No reason given' });
    return DriverService.softDelete(driverId);
  },

  /**
   * Fleet Management: Check for expiring documents
   */
  checkDocumentExpiry: (settings) => {
    try {
      const allDrivers = Utils.getData(Schema.Sheets.DRIVERS);
      const now = new Date();
      const warningDays = 30;
      
      const alerts = [];

      allDrivers.forEach(d => {
        if (d.status === DriverStatus.DELETED) return;

        const docs = [
          { type: 'ביטוח', date: d.insurance_expiry, key: 'insurance' },
          { type: 'רישיון נהיגה', date: d.license_expiry, key: 'license' },
          { type: 'מסמכי רכב', date: d.car_doc_expiry, key: 'car_doc' }
        ];

        docs.forEach(doc => {
          if (!doc.date) return;
          const expiry = new Date(doc.date);
          const diffDays = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays <= 0) {
            alerts.push({
              driverId: d.driver_id,
              driverName: d.driver_name,
              docType: doc.type,
              status: 'EXPIRED',
              expiryDate: Utils.formatDateTime(expiry),
              daysLeft: diffDays
            });
          } else if (diffDays <= warningDays) {
            alerts.push({
              driverId: d.driver_id,
              driverName: d.driver_name,
              docType: doc.type,
              status: 'EXPIRING_SOON',
              expiryDate: Utils.formatDateTime(expiry),
              daysLeft: diffDays
            });
          }
        });
      });

      return Utils.json({ ok: true, data: alerts });
    } catch (e) {
      Utils.log("ERROR", "checkDocumentExpiry Failed", e.toString());
      return Utils.error("Failed to check document expiry");
    }
  }
};

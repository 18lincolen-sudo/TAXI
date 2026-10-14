/**
 * Authentication Service
 * Handles admin authentication with secure token management
 * 
 * Dependencies: Utils.gs (for password hashing, token verification)
 */

/**
 * Lightweight in-memory + CacheService rate limiter.
 * Tracks failed attempts per IP/key in CacheService (5 minute window).
 * Returns true if the request is ALLOWED, false if rate-limited.
 */
function authRateLimitPass(bucket, maxAttempts, windowSeconds) {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'rl_' + bucket;
    const current = parseInt(cache.get(key) || '0', 10);
    if (current >= maxAttempts) {
      return false;
    }
    cache.put(key, String(current + 1), windowSeconds);
    return true;
  } catch (e) {
    // If CacheService is unavailable, fail-open (don't block legit users)
    Utils.log('WARN', 'Rate limiter unavailable, allowing request', e.toString());
    return true;
  }
}

function authRateLimitReset(bucket) {
  try {
    CacheService.getScriptCache().remove('rl_' + bucket);
  } catch (e) { /* ignore */ }
}

const AuthService = {
  loginAdmin: (payload, settings) => {
    const email = String(payload.email || '').trim().toLowerCase();
    const input = String(payload.password || '').trim();
    if (!email || !input) return Utils.error('יש להזין אימייל וסיסמה');

    const configuredEmail = String(settings['ADMIN_EMAIL'] || '').trim().toLowerCase();
    if (!configuredEmail) {
      Utils.log('ERROR', 'AuthService: ADMIN_EMAIL missing in settings');
      return Utils.error('שגיאת תצורה: אימייל מנהל לא מוגדר');
    }

    // Rate-limit by hashed password + IP-ish identifier (best-effort bucket)
    const clientKey = String(payload.clientId || payload._clientId || 'anon');
    const bucket = 'admin_login_' + clientKey + '_' + Utilities.base64EncodeWebSafe(email).slice(0, 24);
    const configuredMaxAttempts = Number.parseInt(settings['LOGIN_MAX_ATTEMPTS'], 10);
    const maxAttempts = Number.isFinite(configuredMaxAttempts) && configuredMaxAttempts > 0 ? configuredMaxAttempts : 5;
    if (!authRateLimitPass(bucket, maxAttempts, 300)) {
      Utils.log('WARN', 'Admin login rate-limited', { bucket });
      return Utils.json({
        ok: false,
        error: 'יותר מדי ניסיונות כושלים. אנא נסה שוב בעוד 5 דקות.',
        error_code: 'RATE_LIMITED'
      });
    }

    // The login form deliberately requires both configured credentials. Keep
    // the response generic so an attacker cannot enumerate the admin email.
    if (email !== configuredEmail) {
      Utils.log('WARN', 'Admin email mismatch', { hasConfiguredEmail: true });
      return Utils.error('אימות שגוי');
    }

    // Read stored password and salt
    const stored = String(settings['ADMIN_PASSWORD'] || '').trim();
    const salt = Utils.getSecret('ADMIN_SALT') || '';

    if (!stored) {
      Utils.log('ERROR', 'AuthService: ADMIN_PASSWORD missing in settings');
      return Utils.error('שגיאת תצורה: סיסמת מנהל לא מוגדרת');
    }

    // [SEC-002 FIX] Plaintext password comparison removed for security.
    // If no salt exists, generate one and re-hash the stored password.
    let isMatch = false;
    if (!salt) {
        Utils.log('WARN', 'SEC-002: No salt found — generating one and re-hashing', { user: 'admin' });
        const newSalt = Utilities.base64Encode(Utilities.getUuid());
        const newHash = Utils.hashPassword(stored, newSalt);
        SettingsService.save({ ADMIN_PASSWORD: newHash });
        PropertiesService.getScriptProperties().setProperty('ADMIN_SALT', newSalt);
        Utils.log('AUDIT', 'SEC-002: Admin password re-hashed with new salt, plaintext removed');
        isMatch = Utils.verifyPassword(input, newSalt, newHash);
    } else {
        isMatch = Utils.verifyPassword(input, salt, stored);
    }

    if (!isMatch) {
       Utils.log('WARN', 'Auth Failed', { inputLen: input.length, hasSalt: !!salt });
       return Utils.error('אימות שגוי');
    }

    // Successful login – reset the rate-limit bucket for this client
    authRateLimitReset(bucket);

    // Issue short-lived token (1 hour)
    try {
      const token = Utils.issueAdminToken(3600);
      return Utils.json({ ok: true, data: { token, expires_in: 3600 } });
    } catch (e) {
      Utils.log('ERROR', 'issueAdminToken failed', e.toString());
      return Utils.error('שגיאה ביצירת טוקן');
    }
  },

  refreshAdminToken: (payload, settings, authToken) => {
    // Allow refresh by valid current token or by providing password
    try {
      if (authToken && Utils.verifyAdminToken(authToken)) {
        const token = Utils.issueAdminToken(3600);
        return Utils.json({ ok: true, data: { token, expires_in: 3600 } });
      }

      // Else, accept password && issue
      const input = String(payload.password || '').trim();
      if (input) {
        const loginRes = AuthService.loginAdmin({ email: payload.email, password: input }, settings);
        // loginAdmin returns a ContentService output; extract JSON
        try {
          const parsed = JSON.parse(loginRes.getContent());
          if (parsed && parsed.ok && parsed.data && parsed.data.token) {
            return Utils.json({ ok: true, data: { token: parsed.data.token, expires_in: parsed.data.expires_in || 3600 } });
          }
        } catch (e) { /* fallthrough */ }
      }

      return Utils.error('Unauthorized');
    } catch (e) {
      Utils.log('ERROR', 'refreshAdminToken failed', e.toString());
      return Utils.error('שגיאה ברענון הטוקן');
    }
  },

  checkAuthStatus: (payload, settings, authToken) => {
    // This allows the frontend to verify if its stored token is still valid
    const token = authToken || payload.token || (payload.request && payload.request.authToken);
    if (!token) return Utils.json({ ok: false, error: 'Token missing' });

    // Check if it's an admin token
    if (Utils.checkAuth(token, 'admin', settings)) {
      return Utils.json({ ok: true, data: { type: 'admin', valid: true } });
    }

    // Check if it's a driver token
    if (Utils.checkAuth(token, 'driver', settings)) {
      return Utils.json({ ok: true, data: { type: 'driver', valid: true } });
    }

    // Passenger sessions use a phone-bound pas_<phone>_<secret> token.
    if (Utils.checkAuth(token, 'passenger', settings)) {
      return Utils.json({ ok: true, data: { type: 'passenger', valid: true } });
    }

    return Utils.json({ ok: false, error: 'Invalid Token', valid: false });
  },

  /**
   * Secure Login using Firebase ID Token
   * Verifies the token with Google Identity Toolkit and logs in the driver
   */
  loginWithFirebaseToken: (payload, settings) => {
    const idToken = payload.idToken;
    if (!idToken) return Utils.error('Missing ID Token');

    const apiKey = settings['FIREBASE_API_KEY'] || Utils.getSecret('FIREBASE_API_KEY');
    if (!apiKey) return Utils.error('Server Configuration Error: API Key missing');

    try {
      // 1. Verify Token with Google Identity Toolkit
      const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`;
      const response = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ idToken: idToken })
      });
      
      const data = JSON.parse(response.getContentText());
      if (!data.users || data.users.length === 0) {
        return Utils.error('Invalid Token');
      }

      const firebaseUser = data.users[0];
      const phoneNumber = firebaseUser.phoneNumber; // Format: +972501234567

      if (!phoneNumber) {
        return Utils.error('Token does not contain phone number');
      }

      // 2. Normalize Phone for Internal System
      // Remove +972 and add 0
      const localPhone = '0' + phoneNumber.replace('+972', '').replace(/^\+/, '');
      
      Utils.log("AUDIT", "SecureLogin", { phone: localPhone, uid: firebaseUser.localId });

      // 3. Delegate to Internal Login Logic
      // We'll reuse the logic from DriverService.login but trust the input
      // Since DriverService.login calls might be protected or expect raw passwords (which we don't have),
      // we'll implement a 'trustedLogin' or just search and issue token directly here.
      
      const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'phone', { transformKey: k => Utils.normalizePhone(k) });
      const driver = driversMap.get(Utils.normalizePhone(localPhone));
      
      if (!driver) {
         // Optional: Auto-registration or error
         return Utils.error('Driver not found. Please register first.');
      }
      
      if (driver.status !== DriverStatus.ACTIVE) {
         return Utils.error('Driver blocked or pending approval');
      }

      // Update Last Login
      try {
        const ss = Utils.getSS();
        const sheet = ss.getSheetByName(Schema.Sheets.DRIVERS);
        // We know the phone matches, find row by ID or Phone scan
        // Optimization: driver object usually doesn't have row index in getDataMap unless configured.
        // Let's rely on DriverService to update if needed, or just skip it for speed.
        // Actually, let's just issue the token.
      } catch (e) {}

      // Issue Session Token via the existing driver login flow (creates/rotates session_secret)
      return DriverService.login(localPhone);

    } catch (e) {
      Utils.log("ERROR", "Firebase Token Verification Failed", e.toString());
      return Utils.error('Token Verification Failed');
    }
  },

  /**
   * Request Custom OTP (Sent via WhatsApp Bridge)
   * Replaces Firebase SMS Auth
   */
  requestOTP: (payload, settings, authToken) => {
    const rawPhone = String(payload.phone || '').trim();
    if (!rawPhone) return Utils.error('Missing phone number');

    const phone = Utils.normalizePhone(rawPhone);
    if (!phone) return Utils.error('Invalid phone number format');

    const type = payload.type || 'passenger'; // driver or passenger

    if (type === 'driver_phone_change') {
      if (!Utils.checkAuth(authToken, 'driver', settings)) return Utils.error('Unauthorized', 401);
      const driverId = String(authToken).split('_')[1];
      const cache = CacheService.getScriptCache();
      const throttleKey = `driver_phone_change_request_${driverId}`;
      const requests = Number(cache.get(throttleKey) || 0);
      if (requests >= 3) return Utils.error('Too many verification requests. Try again later.');
      cache.put(throttleKey, String(requests + 1), 600);
      const drivers = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id');
      const driver = drivers.get(driverId);
      if (!driver || driver.status !== DriverStatus.ACTIVE) return Utils.error('Active driver session required', 401);
      const byPhone = Utils.getDataMap(Schema.Sheets.DRIVERS, 'phone', { transformKey: k => Utils.normalizePhone(k) });
      const owner = byPhone.get(phone);
      if (owner && String(owner.driver_id) !== driverId) return Utils.error('Phone number is already in use');
    }

    // Validate driver exists before sending OTP
    if (type === 'driver') {
      // Authentication must read the canonical sheet. A stale cache entry
      // must never make a registered driver appear unregistered.
      const driver = Utils.getData(Schema.Sheets.DRIVERS, true).find(item =>
        Utils.normalizePhone(item.phone) === phone
      );
      if (!driver) {
        return Utils.json({
          ok: false,
          error: 'DRIVER_NOT_FOUND',
          code: 404,
          message: 'Driver is not registered. Complete registration from the ride invitation.'
        });
      }
      const driverStatus = String(driver.status || '').trim().toLowerCase();
      if (driverStatus === String(DriverStatus.BLOCKED).toLowerCase() || driverStatus === String(DriverStatus.DELETED).toLowerCase()) {
        return Utils.json({ ok: false, error: 'DRIVER_NOT_ACTIVE', code: 403, message: 'Driver account is blocked.' });
      }
      if (driverStatus !== String(DriverStatus.ACTIVE).toLowerCase()) {
        return Utils.json({
          ok: false,
          error: 'DRIVER_REGISTRATION_REQUIRED',
          code: 409,
          message: 'Complete your driver profile from the ride invitation.'
        });
      }
    }
    // [SEC-004 FIX] Use cryptographically secure OTP
    // Uses random bytes with hex encoding for better entropy than hashCode
    const randomBytes = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    // Extract only numeric characters and generate 6-digit OTP
    const numericChars = randomBytes.replace(/\D/g, '');
    const otp = (parseInt(numericChars.substring(0, 8), 10) % 1000000).toString().padStart(6, '0');
    const otpFingerprint = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, `${phone}:${otp}`)
    ).replace(/=+$/, '');
    const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    // Store in CacheService for 5 minutes
    const cache = CacheService.getScriptCache();
    const otpKey = type === 'driver_phone_change' ? `otp_driver_phone_change_${String(authToken).split('_')[1]}_${phone}` : 'otp_' + phone;
    cache.put(otpKey, otp, 300);

    // Format WhatsApp Message
    const isDriver = type === 'driver' || type === 'driver_phone_change';
    const msgText = `🚕 *TAXI PRO*\n\nקוד האימות שלך ב${isDriver ? 'פורטל נהגים' : 'אפליקציה'} הוא:\n*${otp}*\n\n_הקוד בתוקף ל-5 דקות._`;

    // Send via WhatsApp Bridge
    const targetUrls = Utils.getWhatsAppUrls(settings);
    const bridgeKeyRaw = Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'];
    
    // SEC-002 FIX: Handle [HIDDEN] placeholder properly
    const bridgeKey = (bridgeKeyRaw && bridgeKeyRaw !== '[HIDDEN]' && bridgeKeyRaw !== '[SECURELY_STORED_IN_PROPS]') ? bridgeKeyRaw : null;

    if (targetUrls.length === 0 || !bridgeKey) {
      Utils.log('ERROR', 'WhatsApp Bridge not configured or key is masked', { phone, hasUrls: targetUrls.length > 0, hasKey: !!bridgeKey });
      return Utils.json({ 
        ok: false, 
        error: 'Messaging gateway not configured. Please ensure WHATSAPP_BRIDGE_URL or WHATSAPP_RENDER_URL is set.',
        error_code: 'GATEWAY_UNCONFIGURED'
      });
    }

    try {
      const toJid = '972' + phone.substring(1) + '@s.whatsapp.net';
      const result = WhatsAppService.sendMessage(toJid, msgText, settings, {
        maxRetries: 2,
        timeout: 7000,
        context: { type, phone }
      });

      if (result.ok) {
        Utils.log('INFO', 'OTP Sent via WhatsApp', {
          phoneSuffix: phone.slice(-4),
          type,
          messageId: result.messageId,
          otpFingerprint,
          expiresAt: otpExpiresAt
        });
        return Utils.json({ ok: true, message: 'OTP sent' });
      }

      Utils.log('ERROR', 'OTP WhatsApp send failed', {
        phone,
        type,
        error: result.error,
        errorType: result.errorType,
        details: result.details,
        otpFingerprint,
        expiresAt: otpExpiresAt
      });
      return Utils.error('Failed to send WhatsApp message via bridge. ' + (result.error || 'Please check bridge settings.'));
    } catch (err) {
      Utils.log('ERROR', 'Bridge connection failed for OTP', err.message);
      return Utils.error('Messaging gateway offline');
    }
  },

  /**
   * Test Connectivity from GAS to Local Bridge
   * Action: testBridgeConnection
   */
  testBridgeConnection: (payload, settings) => {
    const targetUrls = Utils.getWhatsAppUrls(settings);
    const bridgeKey = Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'];
    
    if (targetUrls.length === 0) return Utils.error('Bridge URL not configured');
    
    const results = [];
    for (const baseUrl of targetUrls) {
      try {
        const options = {
          method: 'post',
          contentType: 'application/json',
          headers: { 'x-api-key': bridgeKey },
          payload: JSON.stringify({
            text: '🔔 בדיקת חיבור מערכת (System Ping)',
            jid: (payload.testPhone || '0501234567') + '@s.whatsapp.net'
          }),
          muteHttpExceptions: true
        };

        const resp = UrlFetchApp.fetch(`${baseUrl}/new-order`, options);
        const code = resp.getResponseCode();
        results.push({ url: baseUrl, status: code === 200 ? 'ONLINE ✅' : `ERROR ${code}` });
      } catch (err) {
        results.push({ url: baseUrl, status: `FAILED: ${err.message} ❌` });
      }
    }

    return Utils.json({ ok: true, results });
  },

  /**
   * Verify Custom OTP
   */
  verifyOTP: (payload, settings, authToken) => {
    const rawPhone = String(payload.phone || '').trim();
    const providedOtp = String(payload.otp || '').trim();
    const type = payload.type || 'passenger';

    if (!rawPhone || !providedOtp) return Utils.error('Missing phone or OTP');
    
    const phone = Utils.normalizePhone(rawPhone);
    const cache = CacheService.getScriptCache();
    if (type === 'driver_phone_change') {
      if (!Utils.checkAuth(authToken, 'driver', settings)) return Utils.error('Unauthorized', 401);
      const driverId = String(authToken).split('_')[1];
      const otpKey = `otp_driver_phone_change_${driverId}_${phone}`;
      const attemptsKey = `otp_driver_phone_change_attempts_${driverId}_${phone}`;
      const attempts = Number(cache.get(attemptsKey) || 0);
      if (attempts >= 5) return Utils.error('Too many verification attempts. Request a new code.');
      const storedChangeOtp = cache.get(otpKey);
      if (!storedChangeOtp || storedChangeOtp !== providedOtp) {
        cache.put(attemptsKey, String(attempts + 1), 300);
        return Utils.error('Invalid or expired verification code');
      }
      cache.remove(otpKey);
      cache.remove(attemptsKey);
      return DriverService.changePhoneAfterOtp(driverId, phone);
    }
    const storedOtp = cache.get('otp_' + phone);

    if (!storedOtp) {
      return Utils.error('הקוד פג תוקף, אנא בקש קוד חדש');
    }

    if (storedOtp !== providedOtp) {
      return Utils.error('קוד אימות שגוי');
    }

    // Verification successful! Remove from cache to prevent replay
    cache.remove('otp_' + phone);

    // Provide access based on type
    if (type === 'driver') {
      Utils.log("AUDIT", "SecureLogin (OTP)", { phone });
      return DriverService.login(phone);
    } else {
      // ISSUE-009 FIX: Persist passenger profile with secure session token
      try {
        const sessionSecret = Utils.generateSalt(16);
        CustomerService.updateProfile({
          customerPhone: phone,
          customer_phone: phone,
          customer_name: payload.name || '', // name may be passed during registration
          session_secret: sessionSecret
        });
        const token = `pas_${phone}_${sessionSecret}`;
        return Utils.json({ ok: true, data: { phone, token } });
      } catch (e) {
        Utils.log('WARN', 'CustomerService.updateProfile failed after OTP verify', e.toString());
        return Utils.error('שגיאה ביצירת התחברות מאובטחת');
      }
    }
  },

  /**
   * Google OAuth Login/Registration
   * Handles user data from Google Identity Services
   */
  loginWithGoogle: (payload, settings, authToken) => {
    const type = payload.type || 'passenger'; // 'driver' or 'passenger'
    const idToken = String(payload.idToken || '');
    if (!idToken) return Utils.error('Missing Google ID token');
    let googleClaims;
    try {
      const tokenInfoResponse = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
        method: 'get', muteHttpExceptions: true
      });
      if (tokenInfoResponse.getResponseCode() !== 200) return Utils.error('Invalid Google ID token', 401);
      googleClaims = JSON.parse(tokenInfoResponse.getContentText());
    } catch (e) {
      Utils.log('WARN', 'Google ID token verification failed', e.toString());
      return Utils.error('Google sign-in verification failed', 401);
    }

    const allowedAudience = String(settings.GOOGLE_CLIENT_ID || settings.VITE_GOOGLE_CLIENT_ID || '758823580836-u6fdtq8kjefh97n464r48ve48stepikc.apps.googleusercontent.com');
    if (String(googleClaims.aud || '') !== allowedAudience || String(googleClaims.email_verified) !== 'true') {
      return Utils.error('Google account or application was not verified', 401);
    }
    const profile = {
      sub: googleClaims.sub,
      email: googleClaims.email,
      name: googleClaims.name || googleClaims.email,
      given_name: googleClaims.given_name,
      family_name: googleClaims.family_name,
      picture: googleClaims.picture,
      email_verified: true
    };
    
    if (!profile || !profile.sub) return Utils.error('Missing Google Profile');

    const passengerPhone = type === 'driver' ? '' : Utils.normalizePhone(String(authToken || '').split('_')[1] || '');
    if (type !== 'driver' && (!Utils.checkAuth(authToken, 'passenger', settings) || !passengerPhone)) {
      return Utils.error('Passenger phone verification is required before linking Google.', 401);
    }
    const requestedPhone = Utils.normalizePhone(payload.phone || '');
    if (type !== 'driver' && requestedPhone && requestedPhone !== passengerPhone) return Utils.error('Google profile does not match the signed-in passenger.', 403);

    const googleId = profile.sub;
    const email = profile.email;
    const name = profile.name;
    
    try {
      if (type === 'driver') {
        const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'google_id');
        let driver = driversMap.get(googleId);

        // Fallback: check by email if google_id not found
        if (!driver && email) {
          const emailMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'email');
          driver = emailMap.get(email);
        }

        if (driver) {
          // User exists, update Google info and return token
          const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
          const canonicalMap = Utils.getCanonicalMap();
          const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => {
            const norm = Utils.normalizeHeader(h);
            return canonicalMap[norm] || norm;
          });
          const idIdx = headers.indexOf('driver_id');
          
          let rowIndex = -1;
          const data = sheet.getDataRange().getValues();
          for (let i = 1; i < data.length; i++) {
            if (Utils.compareIds(data[i][idIdx], driver.driver_id)) {
              rowIndex = i + 1;
              break;
            }
          }

          if (rowIndex > -1) {
             Utils.updateRow(sheet, rowIndex, {
               'google_id': googleId,
               'email': email,
               'given_name': profile.given_name,
               'family_name': profile.family_name,
               'profile_picture': profile.picture,
               'email_verified': profile.email_verified,
               'updated_at': Utils.now()
             });
             return DriverService.login(driver.phone);
          }
        } else {
          // New Driver - Register them with PENDING status
          // [FIX BUG-002] Require a real phone number - reject if absent or placeholder
          const driverPhone = payload.phone || '';
          if (!driverPhone || driverPhone === '0000000000') {
            return Utils.error('נדרש מספר טלפון להשלמת ההרשמה. אנא הזן את מספר הטלפון שלך.');
          }
          const newDriverPayload = {
            driver_name: name,
            email: email,
            phone: driverPhone,
            google_id: googleId,
            given_name: profile.given_name,
            family_name: profile.family_name,
            profile_picture: profile.picture,
            email_verified: profile.email_verified
          };
          return DriverService.register(newDriverPayload, DriverStatus.PENDING);
        }
      } else {
        // Passenger logic
        const customersMap = Utils.getDataMap(Schema.Sheets.CUSTOMERS, 'google_id');
        let customer = customersMap.get(googleId);

        if (!customer && email) {
          const emailMap = Utils.getDataMap(Schema.Sheets.CUSTOMERS, 'email');
          customer = emailMap.get(email);
        }
        if (!customer && passengerPhone) {
          const phoneMap = Utils.getDataMap(Schema.Sheets.CUSTOMERS, 'customer_phone', { transformKey: k => Utils.normalizePhone(k) });
          customer = phoneMap.get(passengerPhone);
        }

        const sheet = Utils.getSS().getSheetByName(Schema.Sheets.CUSTOMERS);
        if (!sheet) {
          setupSystem();
        }
        
        const now = Utils.now();
        const sessionSecret = Utils.generateSalt(16);
        const profileData = {
          'google_id': googleId,
          'email': email,
          'given_name': profile.given_name,
          'family_name': profile.family_name,
          'profile_picture': profile.picture,
          'email_verified': profile.email_verified,
          'customer_name': name,
          'updated_at': now,
          'session_secret': sessionSecret
        };

        if (customer) {
          // Update existing customer
          const data = sheet.getDataRange().getValues();
          const headers = data[0].map(Utils.normalizeHeader);
          const idIdx = headers.indexOf('google_id');
          const emailIdx = headers.indexOf('email');
          
          let rowIndex = -1;
          for (let i = 1; i < data.length; i++) {
            if (data[i][idIdx] === googleId || (email && data[i][emailIdx] === email)) {
              rowIndex = i + 1;
              break;
            }
          }
          
          if (rowIndex > -1) {
            const phoneCol = headers.indexOf('customer_phone');
            const phone = phoneCol > -1 ? Utils.normalizePhone(data[rowIndex - 1][phoneCol]) : '';
            if (!phone || phone !== passengerPhone) return Utils.error('Google account is not linked to this verified passenger phone.', 403);
            Utils.updateRow(sheet, rowIndex, profileData);
            return Utils.json({ ok: true, data: { phone, googleId, token: `pas_${phone}_${sessionSecret}`, name, email, totalRides: Number(customer.total_rides || customer.totalrides || 0), memberSince: customer.created_at || customer.createdat || '' } });
          }
        } else {
          // Create new customer
          const phone = passengerPhone;
          const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
          const row = new Array(headers.length).fill('');
          
          const setVal = (h, val) => {
            const idx = headers.indexOf(Utils.normalizeHeader(h));
            if (idx > -1) row[idx] = val;
          };

          setVal('customer_phone', Utils.formatPhoneForSheet(phone));
          setVal('customer_name', name);
          setVal('total_rides', 0);
          setVal('total_spent', 0);
          setVal('created_at', now);
          setVal('last_ride_date', now);
          setVal('google_id', googleId);
          setVal('email', email);
          setVal('given_name', profile.given_name);
          setVal('family_name', profile.family_name);
          setVal('profile_picture', profile.picture);
          setVal('email_verified', profile.email_verified);
          setVal('session_secret', sessionSecret);

          Utils.appendRowWithRetry(sheet, row);
          return Utils.json({ ok: true, data: { phone, googleId, token: `pas_${phone}_${sessionSecret}`, name, email, totalRides: 0, memberSince: now } });
        }
      }
    } catch (e) {
      Utils.log('ERROR', 'loginWithGoogle failed', e.toString());
      return Utils.error('Google login failed: ' + e.toString());
    }
  },

  /**
   * Reset passenger password — admin only
   * Sends a temporary password or reset link via WhatsApp
   */
  resetPassengerPassword: (payload, settings, authToken) => {
    const isAdmin = Utils.checkAuth(authToken || payload.adminToken, 'admin', settings);
    if (!isAdmin) return Utils.error('Unauthorized', 401);

    const rawPhone = String(payload.phone || payload.customerPhone || '').trim();
    if (!rawPhone) return Utils.error('Missing phone number');

    const phone = Utils.normalizePhone(rawPhone);
    const customersSheet = Utils.getSS().getSheetByName('Customers');
    if (!customersSheet) return Utils.error('Customers sheet not found');

    const headers = customersSheet.getRange(1, 1, 1, customersSheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
    const phoneIdx = headers.indexOf('customer_phone');
    if (phoneIdx < 0) return Utils.error('customer_phone column missing');

    const data = customersSheet.getDataRange().getValues();
    let found = false;
    for (let i = 1; i < data.length; i++) {
      const rowPhone = Utils.normalizePhone(String(data[i][phoneIdx] || ''));
      if (rowPhone === phone) {
        // Generate temporary password
        const tempPass = Math.floor(100000 + Math.random() * 900000).toString();
        const hashed = Utils.hashPassword(tempPass);
        const passIdx = headers.indexOf('password');
        if (passIdx >= 0) {
          customersSheet.getRange(i + 1, passIdx + 1).setValue(hashed);
          Utils.clearCache('Customers');
        }
        Utils.log('AUDIT', 'resetPassengerPassword', { phone, admin: !!authToken });

        // Send temporary password via WhatsApp bridge if available
        try {
          const jid = phone.replace(/^0/, '972') + '@s.whatsapp.net';
          const bridgeUrl = Utils.getWhatsAppUrls(settings).find(u => String(u).includes('https://')) || '';
          if (bridgeUrl) {
            UrlFetchApp.fetch(bridgeUrl + '/send-message', {
              method: 'POST',
              contentType: 'application/json',
              headers: { 'x-api-key': Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'] || '' },
              payload: JSON.stringify({ jid, text: `🔐 סיסמה זמנית לגישה:\n${tempPass}\n\nמומלץ לשנות את הסיסמה מיד אחרי ההתחברות.` }),
              muteHttpExceptions: true
            });
          }
        } catch (e) { /* non-critical */ }

        // [SEC-009 FIX] Do not expose temporary password in response body
        return Utils.json({ ok: true, message: 'Temporary password sent via WhatsApp' });
      }
    }
    return Utils.error('Customer not found');
  }
};

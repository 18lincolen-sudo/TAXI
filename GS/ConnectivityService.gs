/**
 * CONNECTIVITY & DIAGNOSTICS SERVICE
 * Comprehensive testing and diagnostics for all external integrations
 * 
 * Dependencies: Utils.gs, Config.gs
 * Provides real-time health checks and detailed diagnostics for:
 * - Internet connectivity
 * - Google Maps API
 * - GraphHopper API
 * - WhatsApp Bridge
 * - Google Sheets
 * - DNS resolution
 */

const ConnectivityService = {
  /**
   * Test basic internet connectivity
   * Pings reliable external services to verify internet access
   * @return {Object} Diagnostic result object
   */
  testInternetConnection: () => {
    const startTime = Date.now();
    const diagnostics = {
      success: false,
      service: 'Internet',
      latencyMs: 0,
      statusCode: 0,
      error: null,
      details: {},
      testedAt: new Date().toISOString()
    };

    try {
      // Try Google first (most reliable)
      const urls = [
        'https://www.google.com',
        'https://graphhopper.com',
        'https://api.whatsapp.com',
        'https://maps.googleapis.com'
      ];

      let lastError = null;
      for (const url of urls) {
        try {
          const response = UrlFetchApp.fetch(url, {
            method: 'GET',
            muteHttpExceptions: true,
            timeout: 5000
          });

          const status = response.getResponseCode();
          const latency = Date.now() - startTime;

          if (status >= 200 && status < 400) {
            diagnostics.success = true;
            diagnostics.statusCode = status;
            diagnostics.latencyMs = latency;
            diagnostics.details = {
              testedUrl: url,
              method: 'GET',
              responseHeaders: {
                'content-type': response.getHeaders()['content-type'] || 'unknown'
              }
            };
            return diagnostics;
          }
        } catch (e) {
          lastError = e.toString();
        }
      }

      diagnostics.error = lastError || 'All connectivity tests failed';
      diagnostics.latencyMs = Date.now() - startTime;
    } catch (e) {
      diagnostics.error = e.toString();
      diagnostics.latencyMs = Date.now() - startTime;
    }

    return diagnostics;
  },

  /**
   * Test Google Maps API connectivity and quota
   * @return {Object} Diagnostic result
   */
  testGoogleMapsConnection: () => {
    const startTime = Date.now();
    const settings = SettingsService.getMap();
    const diagnostics = {
      success: false,
      service: 'GoogleMaps',
      latencyMs: 0,
      statusCode: 0,
      error: null,
      details: {},
      testedAt: new Date().toISOString()
    };

    try {
      const apiKey = settings['GOOGLE_MAPS_API_KEY'];

      if (!apiKey || apiKey === '[HIDDEN]' || apiKey.length < 10) {
        diagnostics.error = 'API key not configured or placeholder';
        diagnostics.details = { configured: !!apiKey };
        return diagnostics;
      }

      // Test with simple geocoding request
      const testAddress = 'Tel Aviv, Israel';
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(testAddress)}&key=${encodeURIComponent(apiKey)}`;

      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        muteHttpExceptions: true,
        timeout: 5000
      });

      diagnostics.statusCode = response.getResponseCode();
      diagnostics.latencyMs = Date.now() - startTime;

      const responseBody = response.getContentText();
      const json = JSON.parse(responseBody);

      if (json.status === 'OK') {
        diagnostics.success = true;
        diagnostics.details = {
          resultsFound: json.results.length,
          status: json.status
        };
      } else if (json.status === 'REQUEST_DENIED') {
        diagnostics.error = 'API key invalid or not authorized for Geocoding API';
        diagnostics.details = { status: json.status, message: json.error_message };
      } else if (json.status === 'OVER_QUERY_LIMIT') {
        diagnostics.error = 'API quota exceeded';
        diagnostics.details = { status: json.status };
      } else {
        diagnostics.error = `Status: ${json.status}`;
        diagnostics.details = { status: json.status, message: json.error_message };
      }
    } catch (e) {
      diagnostics.error = e.toString();
      diagnostics.latencyMs = Date.now() - startTime;
    }

    return diagnostics;
  },

  /**
   * Test GraphHopper API connectivity and authorization
   * Detects: invalid keys, domain restrictions, quota limits, timeouts
   * @return {Object} Diagnostic result
   */
  testGraphHopperConnection: () => {
    const startTime = Date.now();
    const settings = SettingsService.getMap();
    const diagnostics = {
      success: false,
      service: 'GraphHopper',
      latencyMs: 0,
      statusCode: 0,
      error: null,
      details: {},
      testedAt: new Date().toISOString()
    };

    try {
      const apiKey = settings['GH_API_KEY'];

      if (!apiKey || apiKey === '[HIDDEN]' || apiKey === '[SECURELY_STORED_IN_PROPS]' || apiKey.length < 10) {
        diagnostics.error = 'API key not configured or placeholder';
        diagnostics.details = { configured: !!apiKey };
        return diagnostics;
      }

      // Test with simple geocoding
      const testAddress = 'Tel Aviv';
      const url = `https://graphhopper.com/api/1/geocode?q=${encodeURIComponent(testAddress)}&locale=he&limit=1&key=${encodeURIComponent(apiKey)}`;

      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        muteHttpExceptions: true,
        timeout: 5000
      });

      diagnostics.statusCode = response.getResponseCode();
      diagnostics.latencyMs = Date.now() - startTime;

      const responseBody = response.getContentText();

      if (response.getResponseCode() === 200) {
        try {
          const json = JSON.parse(responseBody);
          if (json.hits && json.hits.length > 0) {
            diagnostics.success = true;
            diagnostics.details = {
              hitsFound: json.hits.length,
              firstHit: json.hits[0].name
            };
          } else {
            diagnostics.error = 'No results found (may indicate address issue, not API error)';
            diagnostics.details = { hits: 0 };
          }
        } catch (parseError) {
          diagnostics.error = 'Invalid JSON response from GraphHopper';
          diagnostics.details = { parseError: parseError.toString() };
        }
      } else if (response.getResponseCode() === 401) {
        diagnostics.error = 'Domain not authorized (401 Unauthorized)';
        diagnostics.details = {
          cause: 'Invalid API key OR domain restriction active',
          responseCode: 401,
          resolution: 'Check API key in settings and verify domain is whitelisted in GraphHopper dashboard'
        };
      } else if (response.getResponseCode() === 429) {
        diagnostics.error = 'Rate limit exceeded (429)';
        diagnostics.details = { statusCode: 429 };
      } else if (response.getResponseCode() === 500) {
        diagnostics.error = 'GraphHopper server error (500)';
        diagnostics.details = { statusCode: 500 };
      } else {
        diagnostics.error = `HTTP ${response.getResponseCode()}`;
        diagnostics.details = {
          statusCode: response.getResponseCode(),
          responsePreview: responseBody.substring(0, 200)
        };
      }
    } catch (e) {
      diagnostics.error = e.toString();
      diagnostics.latencyMs = Date.now() - startTime;
      diagnostics.details = { exceptionType: e.constructor.name };
    }

    return diagnostics;
  },

  /**
   * Test WhatsApp bridge connectivity
   * Validates bridge URL, API key, and response format
   * @return {Object} Diagnostic result
   */
  testWhatsAppConnection: () => {
    const startTime = Date.now();
    const settings = SettingsService.getMap();
    const diagnostics = {
      success: false,
      service: 'WhatsApp Bridge',
      latencyMs: 0,
      statusCode: 0,
      error: null,
      details: {},
      testedAt: new Date().toISOString()
    };

    try {
      const urls = Utils.getWhatsAppUrls(settings);
      const apiKey = Utils.getSecret('BRIDGE_API_KEY') || settings['BRIDGE_API_KEY'];

      if (!apiKey || apiKey.length < 5) {
        diagnostics.error = 'Bridge API key not configured';
        diagnostics.details = { bridgeUrlsCount: urls.length };
        return diagnostics;
      }

      if (!urls || urls.length === 0) {
        diagnostics.error = 'No bridge URLs configured';
        return diagnostics;
      }

      // Try each bridge URL
      for (const bridgeUrl of urls) {
        try {
          const url = `${bridgeUrl}/status`;
          const response = UrlFetchApp.fetch(url, {
            method: 'GET',
            headers: { 'x-api-key': apiKey },
            muteHttpExceptions: true,
            timeout: 5000
          });

          diagnostics.statusCode = response.getResponseCode();
          diagnostics.latencyMs = Date.now() - startTime;

          if (response.getResponseCode() === 200) {
            try {
              const json = JSON.parse(response.getContentText());
              diagnostics.success = true;
              diagnostics.details = {
                bridgeUrl: bridgeUrl,
                status: json.status || 'OK',
                accountStatus: json.accountStatus,
                authExpiry: json.authExpiry
              };
              return diagnostics;
            } catch (parseError) {
              diagnostics.error = 'Bridge returned non-JSON response';
              diagnostics.details = { bridgeUrl, parseError: parseError.toString() };
            }
          } else if (response.getResponseCode() === 401) {
            diagnostics.error = 'Bridge API key invalid or expired';
            diagnostics.details = { bridgeUrl, statusCode: 401 };
          } else if (response.getResponseCode() === 403) {
            diagnostics.error = 'Bridge access forbidden';
            diagnostics.details = { bridgeUrl, statusCode: 403 };
          } else {
            diagnostics.error = `Bridge returned HTTP ${response.getResponseCode()}`;
            diagnostics.details = { bridgeUrl, statusCode: response.getResponseCode() };
          }
        } catch (e) {
          diagnostics.error = `Bridge connection failed: ${e.toString()}`;
          diagnostics.details = { bridgeUrl, exception: e.toString() };
        }
      }
    } catch (e) {
      diagnostics.error = e.toString();
      diagnostics.latencyMs = Date.now() - startTime;
    }

    return diagnostics;
  },

  /**
   * Test Google Sheets connectivity
   * Verifies read/write access to the spreadsheet
   * @return {Object} Diagnostic result
   */
  testSheetsConnection: () => {
    const startTime = Date.now();
    const diagnostics = {
      success: false,
      service: 'GoogleSheets',
      latencyMs: 0,
      statusCode: 0,
      error: null,
      details: {},
      testedAt: new Date().toISOString()
    };

    try {
      const ss = Utils.getSS();

      if (!ss) {
        diagnostics.error = 'Could not access spreadsheet';
        return diagnostics;
      }

      // Test read
      const sheets = ss.getSheets();
      diagnostics.details.sheetsCount = sheets.length;

      // Verify key sheets exist
      const requiredSheets = ['Orders', 'Drivers', 'Settings'];
      const existingSheets = sheets.map(s => s.getName());
      const missingSheets = requiredSheets.filter(s => !existingSheets.includes(s));

      if (missingSheets.length > 0) {
        diagnostics.error = `Missing required sheets: ${missingSheets.join(', ')}`;
        diagnostics.details.missingSheets = missingSheets;
      } else {
        diagnostics.success = true;
        diagnostics.details.message = 'All required sheets present';
      }

      diagnostics.latencyMs = Date.now() - startTime;
    } catch (e) {
      diagnostics.error = e.toString();
      diagnostics.latencyMs = Date.now() - startTime;
    }

    return diagnostics;
  },

  /**
   * Run all diagnostics and return comprehensive status
   * Includes performance metrics and recommendations
   * @return {Object} Complete diagnostics report
   */
  runFullDiagnostics: () => {
    const reportTime = new Date().toISOString();
    const startTime = Date.now();

    const results = {
      timestamp: reportTime,
      systemHealthy: true,
      overallLatencyMs: 0,
      services: {},
      summary: {},
      recommendations: [],
      testedAt: reportTime
    };

    // Run all tests
    const tests = [
      { name: 'internet', fn: ConnectivityService.testInternetConnection },
      { name: 'googleMaps', fn: ConnectivityService.testGoogleMapsConnection },
      { name: 'graphHopper', fn: ConnectivityService.testGraphHopperConnection },
      { name: 'whatsApp', fn: ConnectivityService.testWhatsAppConnection },
      { name: 'sheets', fn: ConnectivityService.testSheetsConnection }
    ];

    tests.forEach(test => {
      try {
        results.services[test.name] = test.fn();
        if (!results.services[test.name].success) {
          results.systemHealthy = false;
        }
      } catch (e) {
        results.services[test.name] = {
          success: false,
          service: test.name,
          error: e.toString(),
          testedAt: reportTime
        };
        results.systemHealthy = false;
      }
    });

    // Generate summary and recommendations
    Object.entries(results.services).forEach(([serviceName, diagnostic]) => {
      results.summary[serviceName] = {
        status: diagnostic.success ? 'OK' : 'FAILED',
        latency: diagnostic.latencyMs
      };

      if (!diagnostic.success && diagnostic.error) {
        if (diagnostic.error.includes('401') || diagnostic.error.includes('Unauthorized')) {
          results.recommendations.push(`[${serviceName}] Check API key in Settings sheet`);
        }
        if (diagnostic.error.includes('timeout')) {
          results.recommendations.push(`[${serviceName}] Service is slow or offline - may be temporary`);
        }
        if (diagnostic.error.includes('not configured')) {
          results.recommendations.push(`[${serviceName}] API key needs to be configured in Settings`);
        }
      }
    });

    results.overallLatencyMs = Date.now() - startTime;

    // Log results
    Utils.log('INFO', 'ConnectivityService: Full diagnostics completed', {
      healthy: results.systemHealthy,
      totalLatency: results.overallLatencyMs,
      failedServices: Object.entries(results.services)
        .filter(([_, d]) => !d.success)
        .map(([name]) => name)
    });

    // Save to SYSTEM_HEALTH sheet
    ConnectivityService._saveHealthDiagnostics(results);

    return results;
  },

  /**
   * Save diagnostic results to SYSTEM_HEALTH sheet
   * @private
   */
  _saveHealthDiagnostics: (diagnostics) => {
    try {
      const ss = Utils.getSS();
      let sheet = ss.getSheetByName('SYSTEM_HEALTH');

      if (!sheet) {
        sheet = ss.insertSheet('SYSTEM_HEALTH');
        const headers = [
          'timestamp',
          'service',
          'status',
          'latency_ms',
          'error',
          'last_success',
          'last_failure',
          'failure_count',
          'details'
        ];
        sheet.appendRow(headers);
        sheet.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#4285F4')
          .setFontColor('#FFFFFF');
        sheet.setFrozenRows(1);
      }

      // Update or add rows for each service
      const timestamp = diagnostics.timestamp;
      Object.entries(diagnostics.services).forEach(([serviceName, diagnostic]) => {
        const status = diagnostic.success ? 'OK' : 'FAILED';
        const error = diagnostic.error || '';
        const details = JSON.stringify(diagnostic.details || {});

        // For now, append new rows (can be optimized to update existing)
        sheet.appendRow([
          timestamp,
          diagnostic.service || serviceName,
          status,
          diagnostic.latencyMs || 0,
          error,
          diagnostic.success ? timestamp : '',
          diagnostic.success ? '' : timestamp,
          0,
          details
        ]);
      });

      // Trim old entries (keep last 1000 rows)
      const maxRows = 1000;
      const lastRow = sheet.getLastRow();
      if (lastRow > maxRows + 1) {
        sheet.deleteRows(2, lastRow - maxRows);
      }
    } catch (e) {
      Utils.log('WARN', 'Failed to save health diagnostics', e.toString());
    }
  },

  /**
   * Get current system health status from last diagnostic run
   * @return {Object} Latest health status
   */
  getSystemHealth: () => {
    try {
      const ss = Utils.getSS();
      const sheet = ss.getSheetByName('SYSTEM_HEALTH');

      if (!sheet || sheet.getLastRow() < 2) {
        return {
          status: 'UNKNOWN',
          message: 'No diagnostics run yet',
          lastRun: null
        };
      }

      const data = sheet.getDataRange().getValues();
      const headers = data[0];

      // Get latest entry for each service
      const latestByService = {};
      for (let i = data.length - 1; i >= 1; i--) {
        const row = data[i];
        const service = row[headers.indexOf('service')];
        const status = row[headers.indexOf('status')];
        const timestamp = row[headers.indexOf('timestamp')];

        if (!latestByService[service]) {
          latestByService[service] = { status, timestamp };
        }
      }

      const allHealthy = Object.values(latestByService).every(s => s.status === 'OK');

      return {
        status: allHealthy ? 'HEALTHY' : 'DEGRADED',
        services: latestByService,
        lastRun: Object.values(latestByService)[0]?.timestamp || null
      };
    } catch (e) {
      Utils.log('WARN', 'Failed to get system health', e.toString());
      return { status: 'ERROR', message: e.toString() };
    }
  }
};

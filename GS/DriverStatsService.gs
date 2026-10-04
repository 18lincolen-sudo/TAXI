/**
 * DRIVER STATS SERVICE - FIX & REBUILD
 * Comprehensive driver statistics calculation with data validation and repair
 * 
 * Dependencies: Utils.gs, Config.gs
 * Features:
 * - Driver stats aggregation from Orders sheet
 * - Data validation and anomaly detection
 * - Automatic repair of corrupted/empty stats
 * - Driver performance metrics
 * - Leaderboard generation
 * - Historical statistics tracking
 */

const DriverStatsService = {
  /**
   * Recalculate all driver statistics from scratch
   * Completely rebuilds stats by analyzing Orders sheet
   * This is the master repair function
   * @return {Object} { success, driverId, stats, affectedCount }
   */
  rebuildAllDriverStats: () => {
    const result = {
      success: false,
      totalDrivers: 0,
      updatedCount: 0,
      errors: [],
      details: {}
    };

    try {
      const ss = Utils.getSS();
      const driversSheet = ss.getSheetByName('Drivers');
      const ordersSheet = ss.getSheetByName('Orders');

      if (!driversSheet || !ordersSheet) {
        result.errors.push('Missing Drivers or Orders sheet');
        return result;
      }

      // Get all drivers
      const drivers = Utils.getData('Drivers');
      result.totalDrivers = drivers.length;

      // Get all orders for analysis
      const orders = Utils.getData('Orders');

      // Build stats map from orders
      const statsMap = DriverStatsService._buildStatsFromOrders(orders);

      // Update each driver row
      const driverData = driversSheet.getDataRange().getValues();
      const headers = driverData[0];

      // Find relevant column indexes
      const driverIdIndex = headers.findIndex(h => 
        Utils.normalizeHeader(h) === 'driver_id'
      );

const totalRidesIndex = headers.findIndex(h => 
         Utils.normalizeHeader(h) === 'total_rides'
       );

       const totalRevenueIndex = headers.findIndex(h =>
         Utils.normalizeHeader(h) === 'total_revenue'
       );

       const avgRatingIndex = headers.findIndex(h =>
         Utils.normalizeHeader(h) === 'average_rating'
       );

       if (driverIdIndex === -1) {
         result.errors.push('driver_id column not found');
         return result;
       }

       // Update rows
       let updatedCount = 0;
       for (let rowIndex = 1; rowIndex < driverData.length; rowIndex++) {
         const driverId = String(driverData[rowIndex][driverIdIndex] || '').trim();

         if (!driverId) continue;

const driverStats = statsMap[driverId] || {
            totalRides: 0,
            totalRevenue: 0,
            averageRating: 0
          };

         // Update columns if they exist
// Update columns if they exist
          if (totalRidesIndex !== -1) {
            driverData[rowIndex][totalRidesIndex] = driverStats.totalRides;
          }

        if (totalRevenueIndex !== -1) {
          driverData[rowIndex][totalRevenueIndex] = driverStats.totalRevenue;
        }

        if (avgRatingIndex !== -1) {
          driverData[rowIndex][avgRatingIndex] = driverStats.averageRating;
        }

        updatedCount++;
      }

      // Write updated data back to sheet
      if (updatedCount > 0) {
        for (let rowIndex = 1; rowIndex < driverData.length; rowIndex++) {
          if (driverData[rowIndex][driverIdIndex]) Utils.queueFirebaseRowSync(driversSheet, rowIndex + 1);
        }
        driversSheet.getDataRange().setValues(driverData);
        SpreadsheetApp.flush();
        Utils.clearCache('Drivers');
        for (let rowIndex = 1; rowIndex < driverData.length; rowIndex++) {
          if (driverData[rowIndex][driverIdIndex]) Utils.syncFirebaseRow(driversSheet, rowIndex + 1);
        }
        result.success = true;
        result.updatedCount = updatedCount;
        result.details = {
          statsSummary: Object.keys(statsMap).length,
          rowsProcessed: updatedCount
        };

        Utils.log('AUDIT', 'DriverStatsService: Rebuilt all driver stats', {
          driverId: 'ALL',
          updatedCount,
          statsCount: Object.keys(statsMap).length
        });
      }
    } catch (e) {
      result.errors.push(e.toString());
      Utils.log('ERROR', 'rebuildAllDriverStats failed', e.toString());
    }

    return result;
  },

  /**
   * Rebuild statistics for a specific driver
   * @param {string} driverId - Driver ID to rebuild stats for
   * @return {Object} { success, driverId, stats }
   */
  rebuildDriverStats: (driverId) => {
    if (!driverId) {
      return { success: false, error: 'driverId is required' };
    }

const result = {
       success: false,
       driverId,
       stats: {
         totalRides: 0,
         completedOrders: 0,
         totalRevenue: 0,
         averageRating: 0,
         averageLatency: 0
       },
      details: {}
    };

    try {
      const orders = Utils.getData('Orders');

      // Filter orders for this driver
      const driverOrders = orders.filter(order => {
        const ordDriverId = String(order.driver_id || '').trim();
        return ordDriverId === String(driverId).trim();
      });

      // Calculate stats
      let completedCount = 0;
      let totalRevenue = 0;
      let totalRating = 0;
      let ratingCount = 0;
      let totalLatency = 0;
      let latencyCount = 0;

      driverOrders.forEach(order => {
        // Count completed orders
        const status = Utils.normalizeStatus(order.status);
        if (status === OrderStatus.COMPLETED || status === OrderStatus.PAID) {
          completedCount++;

          // Accumulate revenue
          const price = Utils.parsePrice(order.price);
          totalRevenue += price;
        }

        // Accumulate ratings
        if (order.rating) {
          const rating = parseFloat(order.rating);
          if (!isNaN(rating)) {
            totalRating += rating;
            ratingCount++;
          }
        }

        // Calculate latency if timestamps available
        if (order.created_at && order.completed_at) {
          try {
            const createdTime = Utils.parseDate(order.created_at);
            const completedTime = Utils.parseDate(order.completed_at);
            if (createdTime && completedTime) {
              const latency = completedTime.getTime() - createdTime.getTime();
              if (latency > 0) {
                totalLatency += latency;
                latencyCount++;
              }
            }
          } catch (e) {
            // Ignore date parsing errors
          }
        }
      });

// Finalize calculations
       result.stats.totalRides = driverOrders.length;
       result.stats.completedOrders = completedCount;
       result.stats.totalRevenue = totalRevenue;
       result.stats.averageRating = ratingCount > 0 ? (totalRating / ratingCount).toFixed(2) : 0;
       result.stats.averageLatency = latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0;

      result.details = {
        ordersAnalyzed: driverOrders.length,
        completedPercentage: driverOrders.length > 0 ? 
          ((completedCount / driverOrders.length) * 100).toFixed(1) : 0,
        ratingsSampled: ratingCount,
        latencySampled: latencyCount
      };

      result.success = true;

      // Update the driver row in Drivers sheet
      try {
        const ss = Utils.getSS();
        const driversSheet = ss.getSheetByName('Drivers');
        if (driversSheet) {
          const allData = driversSheet.getDataRange().getValues();
          const headers = allData[0];
          const driverIdIndex = headers.findIndex(h => 
            Utils.normalizeHeader(h) === 'driver_id'
          );

          if (driverIdIndex !== -1) {
            // Find and update driver row
            for (let i = 1; i < allData.length; i++) {
              if (String(allData[i][driverIdIndex]).trim() === String(driverId).trim()) {
                const totalRidesIndex = headers.findIndex(h => Utils.normalizeHeader(h) === 'total_rides');
                const totalRevenueIndex = headers.findIndex(h => Utils.normalizeHeader(h) === 'total_revenue');
                const avgRatingIndex = headers.findIndex(h => Utils.normalizeHeader(h) === 'average_rating');

                if (totalRidesIndex !== -1) allData[i][totalRidesIndex] = result.stats.totalRides;
                if (totalRevenueIndex !== -1) allData[i][totalRevenueIndex] = result.stats.totalRevenue;
                if (avgRatingIndex !== -1) allData[i][avgRatingIndex] = result.stats.averageRating;

                Utils.queueFirebaseRowSync(driversSheet, i + 1);
                driversSheet.getDataRange().setValues(allData);
                SpreadsheetApp.flush();
                Utils.clearCache('Drivers');
                Utils.syncFirebaseRow(driversSheet, i + 1);
                break;
              }
            }
          }
        }
      } catch (e) {
        Utils.log('WARN', 'Failed to update driver row', e.toString());
      }

Utils.log('DEBUG', 'DriverStatsService: Rebuilt driver stats', {
         driverId,
         totalRides: result.stats.totalRides,
         completedOrders: completedCount
       });
    } catch (e) {
      result.success = false;
      result.error = e.toString();
      Utils.log('ERROR', 'rebuildDriverStats failed', { driverId, error: e.toString() });
    }

    return result;
  },

  /**
   * Build stats map from orders sheet
   * @private
   */
  _buildStatsFromOrders: (orders) => {
    const statsMap = {};

    orders.forEach(order => {
      const driverId = String(order.driver_id || '').trim();

      if (!driverId || driverId === 'null' || driverId === '') {
        return; // Skip invalid driver IDs
      }

      // Initialize if not seen before
      if (!statsMap[driverId]) {
        statsMap[driverId] = {
          totalOrders: 0,
          completedOrders: 0,
          totalRevenue: 0,
          totalRating: 0,
          ratingCount: 0
        };
      }

      // Count this order
      statsMap[driverId].totalOrders++;

      // Check if completed
      const status = Utils.normalizeStatus(order.status);
      if (status === OrderStatus.COMPLETED || status === OrderStatus.PAID) {
        statsMap[driverId].completedOrders++;

        // Add revenue
        const price = Utils.parsePrice(order.price);
        statsMap[driverId].totalRevenue += price;
      }

      // Add rating if present
      if (order.rating) {
        const rating = parseFloat(order.rating);
        if (!isNaN(rating) && rating > 0) {
          statsMap[driverId].totalRating += rating;
          statsMap[driverId].ratingCount++;
        }
      }
    });

    // Calculate averages
    Object.entries(statsMap).forEach(([driverId, stats]) => {
      stats.averageRating = stats.ratingCount > 0 ?
        parseFloat((stats.totalRating / stats.ratingCount).toFixed(2)) : 0;
    });

    return statsMap;
  },

  /**
   * Validate driver stats and detect anomalies
   * @return {Object} { valid, issues, recommendations }
   */
  validateDriverStats: () => {
    const result = {
      valid: true,
      issues: [],
      recommendations: [],
      details: {}
    };

    try {
      const drivers = Utils.getData('Drivers');
      const orders = Utils.getData('Orders');

      // Build reference stats
      const referenceStats = DriverStatsService._buildStatsFromOrders(orders);

      result.details.driversChecked = drivers.length;
      let anomalies = 0;

      drivers.forEach(driver => {
        const driverId = String(driver.driver_id || '').trim();
        if (!driverId) return;

        const reportedOrders = parseFloat(driver.total_rides) || 0;
        const actualOrders = referenceStats[driverId]?.totalOrders || 0;

        // Check for mismatch
        if (reportedOrders !== actualOrders) {
          result.issues.push(
            `Driver ${driverId}: reported ${reportedOrders} orders but actual is ${actualOrders}`
          );
          anomalies++;
          result.valid = false;
        }

        // Check for zero orders with actual orders
        if (reportedOrders === 0 && actualOrders > 0) {
          result.issues.push(
            `Driver ${driverId}: has ${actualOrders} orders but total_rides is 0`
          );
          anomalies++;
        }
      });

      if (anomalies > 0) {
        result.recommendations.push(
          `Found ${anomalies} anomalies. Run rebuildAllDriverStats() to fix.`
        );
      }

      result.details.anomaliesFound = anomalies;
    } catch (e) {
      result.valid = false;
      result.issues.push(e.toString());
    }

    return result;
  },

  /**
   * Get driver leaderboard
   * @param {number} limit - Number of top drivers to return
   * @return {Object} { success, leaderboard }
   */
  getLeaderboard: (limit = 20) => {
    const result = {
      success: false,
      leaderboard: []
    };

    try {
      const drivers = Utils.getData('Drivers');
      const orders = Utils.getData('Orders');

      // Build stats
      const statsMap = DriverStatsService._buildStatsFromOrders(orders);

      // Combine with driver info
      const leaderboard = drivers
        .map(driver => {
          const driverId = String(driver.driver_id || '').trim();
          const stats = statsMap[driverId] || {
            totalOrders: 0,
            completedOrders: 0,
            totalRevenue: 0,
            averageRating: 0
          };

          return {
            driverId,
            driverName: driver.driver_name || 'Unknown',
            phone: driver.phone || '',
            totalOrders: stats.totalOrders,
            completedOrders: stats.completedOrders,
            completionRate: stats.totalOrders > 0 ?
              ((stats.completedOrders / stats.totalOrders) * 100).toFixed(1) : 0,
            totalRevenue: stats.totalRevenue,
            averageRevenue: stats.totalOrders > 0 ?
              (stats.totalRevenue / stats.totalOrders).toFixed(2) : 0,
            averageRating: stats.averageRating,
            status: driver.status || 'unknown'
          };
        })
        .filter(d => d.totalOrders > 0) // Only drivers with orders
        .sort((a, b) => b.totalOrders - a.totalOrders)
        .slice(0, limit);

      result.success = true;
      result.leaderboard = leaderboard;
    } catch (e) {
      Utils.log('ERROR', 'getLeaderboard failed', e.toString());
    }

    return result;
  },

  /**
   * Get driver performance insights
   * @param {string} driverId - Driver ID
   * @return {Object} Performance metrics
   */
  getDriverInsights: (driverId) => {
    const result = {
      success: false,
      driverId,
      metrics: {},
      trends: {}
    };

    try {
      const orders = Utils.getData('Orders');

      // Filter for this driver
      const driverOrders = orders.filter(o => String(o.driver_id || '').trim() === String(driverId).trim());

      if (driverOrders.length === 0) {
        result.metrics = {
          totalOrders: 0,
          completedOrders: 0,
          cancelledOrders: 0,
          averageRating: 0
        };
        result.success = true;
        return result;
      }

      // Calculate metrics
      let completed = 0;
      let cancelled = 0;
      let ratings = [];
      let responseTimes = [];

      driverOrders.forEach(order => {
        const status = Utils.normalizeStatus(order.status);
        if (status === OrderStatus.COMPLETED || status === OrderStatus.PAID) {
          completed++;
        } else if (status === OrderStatus.CANCELLED) {
          cancelled++;
        }

        if (order.rating) {
          const rating = parseFloat(order.rating);
          if (!isNaN(rating)) ratings.push(rating);
        }

        // Calculate response time
        if (order.created_at && order.assigned) {
          try {
            const created = Utils.parseDate(order.created_at);
            const assigned = new Date(order.assigned);
            const time = assigned.getTime() - created.getTime();
            if (time > 0) responseTimes.push(time);
          } catch (e) {
            // Ignore
          }
        }
      });

      result.metrics = {
        totalOrders: driverOrders.length,
        completedOrders: completed,
        cancelledOrders: cancelled,
        cancellationRate: ((cancelled / driverOrders.length) * 100).toFixed(1),
        completionRate: ((completed / driverOrders.length) * 100).toFixed(1),
        averageRating: ratings.length > 0 ?
          (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2) : 0,
        minRating: ratings.length > 0 ? Math.min(...ratings) : 0,
        maxRating: ratings.length > 0 ? Math.max(...ratings) : 0,
        averageResponseTime: responseTimes.length > 0 ?
          Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length / 1000) : 0
      };

      result.success = true;
    } catch (e) {
      Utils.log('ERROR', 'getDriverInsights failed', { driverId, error: e.toString() });
    }

    return result;
  }
};

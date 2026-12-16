function _resolveRidePaymentExemption(settings, driver, assignedOrders, driverId) {
  const paymentRequestsEnabled = String((settings || {}).PAYMENT_REQUESTS_ENABLED ?? 'FALSE')
    .trim().toUpperCase() !== 'FALSE';
  if (!paymentRequestsEnabled) return 'GLOBAL_PAUSE';

  const configuredRides = Number(driver && driver.free_rides_granted);
  const grantedRides = Number.isSafeInteger(configuredRides) && configuredRides > 0
    ? configuredRides
    : 0;
  const completedRides = assignedOrders.filter(order =>
    Utils.compareIds(order.driver_id, driverId) &&
    String(order.payment_exemption || '').toUpperCase() === 'FREE_RIDE' &&
    Utils.normalizeStatus(order.status) === OrderStatus.COMPLETED
  ).length;
  const reservedRides = assignedOrders.filter(order => {
    if (!Utils.compareIds(order.driver_id, driverId) ||
        String(order.payment_exemption || '').toUpperCase() !== 'FREE_RIDE') return false;
    const status = Utils.normalizeStatus(order.status);
    return status !== OrderStatus.COMPLETED && status !== OrderStatus.CANCELLED;
  }).length;
  return grantedRides > completedRides + reservedRides ? 'FREE_RIDE' : '';
}

function _getOrderAssignmentCoreMethods() {
  return {
  assignDriverToOrder: (orderId, driver, settings) => {
    const lock = LockService.getScriptLock();
    try {
      // Concurrency Fix: Wait up to 30s for lock, fail if busy
      const WAIT_MS = 30000;
      if (!lock.tryLock(WAIT_MS)) {
        Utils.log("ERROR", "assignDriverToOrder: Lock Failed", { orderId });
        return Utils.error('System Busy - try again');
      }

      // [SECURITY] Ensure we have the absolute latest data after locking
      SpreadsheetApp.flush();

      const ss = Utils.getSS();
      const sheet = ss.getSheetByName(Schema.Sheets.ORDERS);
      Utils.ensureHeaders(Schema.Sheets.ORDERS, ['payment_exemption']);
      Utils.ensureHeaders(Schema.Sheets.DRIVERS, ['free_rides_granted', 'free_rides_remaining']);
      const data = sheet.getDataRange().getValues();
      const canonicalMap = Utils.getCanonicalMap();
      const headers = data[0].map(h => {
        const norm = Utils.normalizeHeader(h);
        return canonicalMap[norm] || norm;
      });
      const idIdx = headers.indexOf('order_id');
      const statusIdx = headers.indexOf('status');

      if (idIdx === -1 || statusIdx === -1) return Utils.error('System Data Error');

      let rowIndex = -1;
      let currentStatus = '';

      for (let i = 1; i < data.length; i++) {
        if (Utils.compareIds(data[i][idIdx], orderId)) {
          rowIndex = i + 1;
          currentStatus = String(data[i][statusIdx] || '').toLowerCase(); // Normalize
          break;
        }
      }

      if (rowIndex === -1) return Utils.error('ORDER_NOT_FOUND', 404);

      // [ATOMIC CHECK] Final verification of status from a fresh cell read
      // This protects against any potential caching issues with getValues()
      const atomicStatus = String(sheet.getRange(rowIndex, statusIdx + 1).getValue() || '').toLowerCase();
      if (atomicStatus !== currentStatus) {
           Utils.log("WARN", "Race condition detected - atomic status differs from range status", { orderId, range: currentStatus, atomic: atomicStatus });
           currentStatus = atomicStatus;
      }

      // CRITICAL GUARD: Check if already taken
      const normStatus = Utils.normalizeStatus(currentStatus);
      const driverIdIdx = headers.indexOf('driver_id');
      const driverNameIdx = headers.indexOf('driver_name') > -1
        ? headers.indexOf('driver_name')
        : headers.indexOf('drivername');
      const currentDriverId = driverIdIdx > -1
        ? sheet.getRange(rowIndex, driverIdIdx + 1).getValue()
        : '';
      const currentDriverName = driverNameIdx > -1
        ? sheet.getRange(rowIndex, driverNameIdx + 1).getValue()
        : '';
      const paymentExemptionIdx = headers.indexOf('payment_exemption');
      const currentPaymentExemption = paymentExemptionIdx > -1
        ? String(data[rowIndex - 1][paymentExemptionIdx] || '')
        : '';
      const activeAssignedStatuses = [
        OrderStatus.ASSIGNED,
        OrderStatus.ARRIVED,
        OrderStatus.WAITING_APPROVAL,
        OrderStatus.PAID,
        OrderStatus.IN_PROGRESS,
        OrderStatus.ON_ROUTE
      ];

      if (currentDriverId && !Utils.compareIds(currentDriverId, driver.driver_id)) {
        return Utils.error(`TAKEN: ${currentDriverName || 'נהג אחר'}`, 409, 'WARN');
      }

      if (currentDriverId && Utils.compareIds(currentDriverId, driver.driver_id) &&
          activeAssignedStatuses.includes(normStatus)) {
        NotificationService.clearDriverInviteToken(orderId);
        Utils.clearCache('Orders');
        return Utils.json({
          ok: true,
          driverPhone: driver.phone,
          driverName: currentDriverName || driver.driver_name || driver.driverName || '',
          message: 'Already assigned to you',
          paymentBypassed: !!currentPaymentExemption,
          paymentExemption: currentPaymentExemption,
          data: {
            paymentBypassed: !!currentPaymentExemption,
            paymentExemption: currentPaymentExemption
          }
        });
      }

      const allowedStatuses = [OrderStatus.PENDING, OrderStatus.BROADCASTED, OrderStatus.NOTIFICATION_FAILED];

      if (!allowedStatuses.includes(normStatus)) {
          const takenBy = currentDriverName || 'נהג אחר';

          // [FIX ISSUE #4] Better error messages based on actual status
          let errorMessage = `סטטוס לא מאפשר קבלה: ${normStatus}`;

          if (normStatus === OrderStatus.WAITING_APPROVAL || normStatus === OrderStatus.ASSIGNED || normStatus === OrderStatus.CONFIRMED) {
               errorMessage = `TAKEN: ${takenBy}`;
          } else if (normStatus === OrderStatus.PAID || normStatus === OrderStatus.WAITING_APPROVAL) {
               errorMessage = `💳 תשלום נדרש לפני קבלת הנסיעה`;
          } else if (normStatus === OrderStatus.COMPLETED) {
               errorMessage = `✅ הנסיעה כבר הושלמה`;
          } else if (normStatus === OrderStatus.CANCELLED) {
               errorMessage = `❌ הנסיעה בוטלה`;
          }

          return Utils.error(errorMessage);
      }

      // [FIX A4] Before writing, do a final atomic cell read to ensure no concurrent
      // execution modified the status between our lock acquisition and now.
      // LockService is global per-script (not per-key), so a second concurrent
      // assignDriverToOrder for a different order could hold the same lock.
      // This check guarantees our specific order is still free.
      const preWriteStatus = Utils.normalizeStatus(
        String(sheet.getRange(rowIndex, statusIdx + 1).getValue() || '').toLowerCase()
      );
      const preWriteDriverId = driverIdIdx > -1
        ? sheet.getRange(rowIndex, driverIdIdx + 1).getValue()
        : '';
      if (preWriteDriverId && !Utils.compareIds(preWriteDriverId, driver.driver_id)) {
        const preWriteDriverName = driverNameIdx > -1
          ? sheet.getRange(rowIndex, driverNameIdx + 1).getValue()
          : '';
        return Utils.error(`TAKEN: ${preWriteDriverName || 'נהג אחר'}`, 409, 'WARN');
      }
      if (preWriteDriverId && Utils.compareIds(preWriteDriverId, driver.driver_id) &&
          activeAssignedStatuses.includes(preWriteStatus)) {
        NotificationService.clearDriverInviteToken(orderId);
        Utils.clearCache('Orders');
        return Utils.json({
          ok: true,
          driverPhone: driver.phone,
          driverName: currentDriverName || driver.driver_name || driver.driverName || '',
          message: 'Already assigned to you',
          paymentBypassed: !!currentPaymentExemption,
          paymentExemption: currentPaymentExemption,
          data: {
            paymentBypassed: !!currentPaymentExemption,
            paymentExemption: currentPaymentExemption
          }
        });
      }
      if (!allowedStatuses.includes(preWriteStatus)) {
        Utils.log("WARN", "Atomic pre-write check failed — order taken by concurrent request", { orderId, status: preWriteStatus });
        const preWriteDriverName = driverNameIdx > -1
          ? sheet.getRange(rowIndex, driverNameIdx + 1).getValue()
          : '';
        return Utils.error(`TAKEN: ${preWriteDriverName || 'נהג אחר'}`, 409, 'WARN');
      }

      // DIRECT UPDATE (No heavy OrderService.update recursion inside Lock)
        const set = (col, val) => {
          // Support both normalized header formats: underscored and compact.
          // This ensures driver/customer fields are written to either column variant.
          const aliasMap = {
            driverphone: 'driver_phone',
            driver_phone: 'driverphone',
            driverid: 'driver_id',
            driver_id: 'driverid',
            drivername: 'driver_name',
            driver_name: 'drivername',
            customerphone: 'customer_phone',
            customer_phone: 'customerphone'
          };

          const colsToSet = [col];
          if (aliasMap[col]) colsToSet.push(aliasMap[col]);

          colsToSet.forEach(c => {
            const cIdx = headers.indexOf(c);
            if (cIdx > -1) {
              const cell = sheet.getRange(rowIndex, cIdx + 1);
              cell.setValue(val);
              // If this is a phone column, enforce TEXT format
              if (c === 'driverphone' || c === 'driver_phone' || c === 'customerphone' || c === 'customer_phone') {
                try { cell.setNumberFormat('@'); } catch (e) { /* ignore */ }
              }
            }
          });
        };

      const commissionIdx = headers.indexOf('commission');
      const driverProfitIdx = headers.indexOf('driver_profit');
      const priceIdx = headers.indexOf('price');
      const assignedPrice = priceIdx > -1 ? Utils.parsePrice(sheet.getRange(rowIndex, priceIdx + 1).getValue()) : 0;
      const activeSettings = settings || SettingsService.getMap();
      const quotaDriver = Utils.getData(Schema.Sheets.DRIVERS, true).find(item =>
        Utils.compareIds(item.driver_id || item.driverid, driver.driver_id || driver.driverId)
      );
      const driverIdColumn = headers.indexOf('driver_id');
      const statusColumn = headers.indexOf('status');
      const assignedOrders = paymentExemptionIdx > -1 && driverIdColumn > -1 && statusColumn > -1
        ? data.slice(1).map(row => ({
            driver_id: row[driverIdColumn],
            payment_exemption: row[paymentExemptionIdx],
            status: row[statusColumn]
          }))
        : [];
      const paymentExemption = _resolveRidePaymentExemption(
        activeSettings,
        quotaDriver,
        assignedOrders,
        driver.driver_id || driver.driverId
      );
      const existingCommission = commissionIdx > -1 ? sheet.getRange(rowIndex, commissionIdx + 1).getValue() : '';
      const assignedCommission = paymentExemption === 'FREE_RIDE'
        ? 0
        : Utils.parsePrice(existingCommission) > 0
        ? Utils.parsePrice(existingCommission)
        : calculateCommissionAmount(assignedPrice, activeSettings);
      const assignedStatus = paymentExemption ? OrderStatus.PAID : OrderStatus.ASSIGNED;
      Utils.queueFirebaseRowSync(sheet, rowIndex);
      set('status', assignedStatus);
      set('drivername', driver.driver_name || driver.driverName);
      set('driverid', driver.driver_id || driver.driverId);
      set('driverphone', Utils.formatPhoneForSheet(driver.phone));
      set('payment_completed', false);
      set('payment_exemption', paymentExemption);
      if (commissionIdx > -1) set('commission', assignedCommission);
      if (driverProfitIdx > -1) {
        set('driver_profit', paymentExemption === 'FREE_RIDE'
          ? assignedPrice
          : Math.max(0, assignedPrice - assignedCommission));
      }
      set('updatedat', new Date());

      // Force commit before reading back to ensure we get the latest state including any potentially triggered formulas (though we shouldn't rely on them)
      SpreadsheetApp.flush(); // RESTORED: Critical for data integrity to prevent race conditions
      Utils.clearCache('Orders');
      // Once the order is atomically assigned, invalidate the shared bearer link
      // so other recipients cannot continue using the invitation.
      NotificationService.clearDriverInviteToken(orderId);
      PropertiesService.getScriptProperties().deleteProperty(`unassigned_order_attempt_${orderId}`);

      // [SYNC FIX] Ensure Firebase is updated immediately upon assignment
      try {
          if (Firebase.isEnabled()) {
              const firebaseSync = Firebase.update(Utils.getFirebaseOrderPath(orderId), {
                  status: assignedStatus,
                  driver_id: driver.driver_id,
                  driver_name: driver.driver_name,
                  driver_phone: driver.phone,
                  payment_completed: false,
                  payment_exemption: paymentExemption,
                  commission: assignedCommission,
                  driver_profit: paymentExemption === 'FREE_RIDE'
                    ? assignedPrice
                    : Math.max(0, assignedPrice - assignedCommission),
                  updated_at: new Date().toISOString()
              });
              if (!firebaseSync.ok) {
                  Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, operation: 'assign', error: firebaseSync.error });
                  Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
              }
          }
      } catch (e) { Utils.log("WARN", "Firebase Sync Failed in Assign", e.toString()); }

      // Capture state for post-lock actions
      const freshRow = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];
      const freshOrderData = {};
      headers.forEach((h, i) => freshOrderData[h] = freshRow[i]);

      const mappedOrder = {
           // Use both normalized and raw header keys so order data is valid regardless of underscore format.
           order_id: freshOrderData['order_id'] || freshOrderData['orderid'],
           customer_name: freshOrderData['customer_name'] || freshOrderData['customername'],
           customer_phone: freshOrderData['customer_phone'] || freshOrderData['customerphone'],
           pickup_address: freshOrderData['pickup_address'] || freshOrderData['pickupaddress'],
           destination_address: freshOrderData['destination_address'] || freshOrderData['destinationaddress'],
           price: freshOrderData['price'],
           commission: freshOrderData['commission'],
           driver_profit: freshOrderData['driver_profit'],
           payment_exemption: freshOrderData['payment_exemption'],
           pickup_notes: freshOrderData['pickup_notes'] || freshOrderData['pickupnotes'],
           destination_notes: freshOrderData['destination_notes'] || freshOrderData['destinationnotes'],
           pickup_datetime: freshOrderData['pickup_datetime'] || freshOrderData['pickupdatetime'],
           pickup_exact_address: freshOrderData['pickup_exact_address'] || freshOrderData['pickupexactaddress'] || '',
           destination_exact_address: freshOrderData['destination_exact_address'] || freshOrderData['destinationexactaddress'] || '',
           broadcast_msg_id: freshOrderData['broadcast_msg_id'] || freshOrderData['broadcastmsgid']
      };

      let freshDriver = driver;
      try {
        const driversMap = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id', { transformKey: k => String(k || '').trim() });
        const ref = driversMap.get(String(driver.driver_id || '').trim());
        if (ref) freshDriver = ref;
      } catch (e) { /* use passed driver */ }

      // [FLOW-03 / BUG-01 FIX] Release database lock BEFORE slow network notification calls
      try { lock.releaseLock(); } catch (e) { /* ignore */ }

      // The assignment is already committed. Keep the driver response fast
      // and let the queue worker deliver notifications with retry.
      if (OrderService._asyncNotificationsEnabled(settings)) {
        let queueResult;
        try { queueResult = OrderService._enqueueAssignmentNotification({ orderId, driver: freshDriver, order: mappedOrder }); }
        catch (queueError) {
          Utils.log('ERROR', 'Assignment committed but notification could not be queued', { orderId, error: queueError.toString() });
          queueResult = { backend: 'failed', error: queueError.toString() };
        }
        const notificationStatus = queueResult.backend === 'failed' ? 'queue_failed' : queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued';
        Utils.log("AUDIT", "DriverAssignedToOrder", { action: 'DriverAssignedToOrder', orderId, driverId: driver.driver_id, notificationStatus });
        return Utils.json({
          ok: true,
          driverPhone: driver.phone,
          notificationStatus,
          notificationError: queueResult.error || undefined,
          paymentBypassed: !!paymentExemption,
          paymentExemption,
          data: { paymentBypassed: !!paymentExemption, paymentExemption }
        });
      }

      try {
          // 1. Notify Driver (Private)
          let assignRes;
          try {
              assignRes = NotificationService._sendWithRetry(
                  'sendDriverAssignment',
                  () => NotificationService.sendDriverAssignment(freshDriver, mappedOrder, settings),
                  3,
                  400
              );
          } catch (notifErr) {
              assignRes = { ok: false, error: notifErr.toString() };
          }

          if (!assignRes || !assignRes.ok) {
              const errDetail = (assignRes && assignRes.error) ? assignRes.error : 'Unknown error';
              Utils.log("ERROR", "Driver Assignment Notification Failed - QUEUING ORDER RETRY", { orderId, error: errDetail });
              let queueResult = null;
              try {
                  queueResult = OrderService._enqueueAssignmentNotification({
                      orderId,
                      driver: freshDriver,
                      order: mappedOrder
                  });
              } catch (queueError) {
                  Utils.log('ERROR', 'Assignment committed but notification retry could not be queued', {
                      orderId,
                      driverId: driver.driver_id,
                      error: queueError.toString()
                  });
              }
              const notificationStatus = queueResult
                  ? (queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued')
                  : 'queue_failed';
              Utils.log("AUDIT", "DriverAssignedToOrder", {
                  action: 'DriverAssignedToOrder',
                  orderId,
                  driverId: driver.driver_id,
                  notificationStatus
              });
              return Utils.json({
                  ok: true,
                  driverPhone: driver.phone,
                  notificationStatus,
                  notificationError: queueResult ? undefined : errDetail,
                  paymentBypassed: !!paymentExemption,
                  paymentExemption,
                  data: { paymentBypassed: !!paymentExemption, paymentExemption }
              });
          }

          // The assignment notice has already been sent to the driver group.
          // Customer receives driver identity and ride details after payment.

          Utils.log("AUDIT", "DriverAssignedToOrder", { action: 'DriverAssignedToOrder', orderId, driverId: driver.driver_id });
          return Utils.json({
            ok: true,
            driverPhone: driver.phone,
            notificationStatus: 'ok',
            paymentBypassed: !!paymentExemption,
            paymentExemption,
            data: { paymentBypassed: !!paymentExemption, paymentExemption }
          });

      } catch (e) {
          Utils.log("ERROR", "Notification Logic Failed", e.toString());
          return Utils.error('שגיאה בשליחת הודעה לנהג: ' + e.toString());
      }

    } catch (e) {
        Utils.log("ERROR", "AssignDriver Critical Fail", { error: e.toString() });
        return Utils.error(e.toString());
    } finally {
      try { lock.releaseLock(); } catch (e) { /* ignore if already released */ }
    }
  },
  unassignDriver: (orderId, settings) => {
    // ISSUE-001 FIX: Require Admin auth for unassigning drivers
    if (!settings) settings = SettingsService.getMap();
    const adminToken = (settings._authToken) || '';
    if (adminToken && !Utils.checkAuth(adminToken, 'admin', settings)) {
      return Utils.error('Unauthorized: Only admin can unassign a driver', 403);
    }
    // SpreadsheetApp.flush(); // REMOVED: Performance Optimization
    const ordersMap = Utils.getDataMap(Schema.Sheets.ORDERS, 'order_id');
    const order = ordersMap.get(orderId);

    if (!order) return Utils.error('הזמנה לא נמצאה', 404);

// 1. Update Order: Reset status to PENDING, remove driver info
     OrderService.update({
         orderId,
         updates: {
             status: OrderStatus.PENDING,
             driver_name: '',
             driver_id: '',
             driver_phone: ''
         }
     }, settings);

    // 2. Notify Groups Again (Re-broadcast)
    // We reconstruct the notification payload
    const notificationOrder = {
        order_id: order.order_id,
        pickup_address: order.pickup_address,
        destination_address: order.destination_address,
        price: order.price,
        pickup_datetime: order.pickup_datetime, // Ensure this format handles strings correctly
        pickup_notes: order.pickup_notes,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone
    };

    NotificationService.sendNewOrder(notificationOrder, settings, OrderService._getOrderNotificationChannels(order));
    Utils.log("AUDIT", "DriverUnassignedFromOrder", { orderId });

    // [HYBRID] Sync Unassign to Firebase
    try {
        Firebase.update(Utils.getFirebaseOrderPath(orderId), {
            status: OrderStatus.PENDING,
            driver_id: null,
            driver_name: null,
            driver_phone: null,
            driver_location: null,
            updated_at: new Date().toISOString()
        });
    } catch (e) { Utils.log("WARN", "Firebase Unassign Sync Failed", e.toString()); }

    return Utils.json({ ok: true });
  },
  };
}

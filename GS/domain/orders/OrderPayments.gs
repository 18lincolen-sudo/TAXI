function _getOrderPaymentsMethods() {
  return {
checkPaymentTimeouts: (settings) => {
      // Logic: If assigned, payment not declared, and updated_at > 15 mins ago -> Unassign and revert to pending
      const lock = LockService.getScriptLock();
      try {
          // Short lock just to prevent overlap
          if (!lock.tryLock(5000)) {
              Utils.log("WARN", "checkPaymentTimeouts: Lock busy - skipping this run", {});
              return Utils.json({ ok: false, error: 'Busy' });
          }

          const now = new Date();
          // Optimization: Use LiteData fetch
          const data = Utils.getLiteData('Orders', ['orderid', 'status', 'updatedat', 'paymentcompleted', 'driverphone', 'driverid', 'drivername']);

          if (data.length === 0) return Utils.json({ ok: true, count: 0 });

          const updates = [];

          for (let i = 0; i < data.length; i++) {
              const row = data[i];
              const status = String(row.status || '').toLowerCase();
              // ISSUE-008 FIX: Sync reset to Firebase immediately so the live map is updated
              updates.forEach(u => {
                  try {
                      Utils.syncFirebaseRow(sheet, u.rowIndex);
                      Firebase.update(Utils.getFirebaseOrderPath(u.orderId), {
                          status: OrderStatus.PENDING,
                          driver_id: null,
                          driver_name: null,
                          driver_phone: null,
                          updated_at: new Date().toISOString()
                      });
                  } catch (fe) { Utils.log('WARN', 'Firebase sync failed on payment timeout reset', fe.toString()); }
              });
              // Auto-resend as "Renewed Order"
              updates.forEach(u => {
                 try { OrderService.resendDetails(u.orderId, settings, true); } catch(e){
                     Utils.log("WARN", "Failed to resend renewed order", e.toString());
                 }
              });
          }

          return Utils.json({ ok: true, count: updates.length });
      } catch (e) {
          Utils.log("ERROR", "checkPaymentTimeouts", e.toString());
          return Utils.error(e.toString());
      } finally {
          lock.releaseLock();
      }
  },
markPaymentCompleted: (payload, settings, t) => {
    // [FIX] BUG: Robust settings loading
    if (!settings) settings = SettingsService.getMap();

    const orderId = String(payload.orderId || payload.order_id || '').replace(/^null$/i, '').trim();

    const lock = LockService.getScriptLock();
    try {
      if (!lock.tryLock(CONSTANTS.LOCK_MEDIUM)) {
        return Utils.error('המערכת עמוסה, נסה שוב בעוד רגע', 503);
      }

      const { phone, authToken } = payload;

      // OPTIMIZATION: Use getLiteData for ultra-fast lookup
      const liteData = SheetRepository.getLite('Orders', Schema.Columns.Orders); // Use full schema for consistency
      const orderIdx = liteData.findIndex(o => Utils.compareIds(o.order_id, orderId));

      if (orderIdx === -1) return Utils.error('הזמנה לא נמצאה', 404);
      const order = liteData[orderIdx];

      // Security: Only the assigned driver can mark payment
      const storedDriverPhone = Utils.normalizePhone(order.driver_phone || order.driverphone || '');
      const inputPhone = Utils.normalizePhone(phone);

      let authorized = false;
      const tokenToCheck = authToken || t;

      // Only a valid admin session can approve a payment. A phone number or
      // trusted-driver flag may report payment, but can never approve it.
      const isAdminByToken = tokenToCheck && Utils.checkAuth(tokenToCheck, 'admin', settings);
      if (isAdminByToken) {
          authorized = true;
          Utils.log("INFO", "Admin Payment Approved", { orderId, method: 'token' });
      }

      // 2. Driver Auth (via token)
      if (!authorized && tokenToCheck && String(tokenToCheck).startsWith('drv_')) {
          const parts = String(tokenToCheck).split('_');
          if (parts.length >= 2) {
              const driverIdFromToken = parts[1];
              const orderDriverId = order.driver_id || order.driverid;
              if (Utils.compareIds(driverIdFromToken, orderDriverId)) {
                  authorized = true;
                  Utils.log("INFO", "Driver Payment Authorized via Token", { orderId, driverId: driverIdFromToken });
              }
          }
      }

      if (!authorized) {
          Utils.log("WARN", "Unauthorized Payment Attempt", {
              orderId,
              inputPhone,
              hasToken: !!tokenToCheck,
              tokenPrefix: tokenToCheck ? String(tokenToCheck).substring(0, 10) : 'NONE',
              hasAdminPass: !!settings['ADMIN_PASSWORD']
          });
          return Utils.error('חוסר הרשאה - רק הנהג המשויך או המנהל יכולים לסמן תשלום');
      }

      const paymentExemption = String(order.payment_exemption || order.paymentexemption || '').toUpperCase();
      if (paymentExemption === 'GLOBAL_PAUSE' || paymentExemption === 'FREE_RIDE') {
          return Utils.error('הנסיעה אושרה ללא בקשת תשלום; אין לדווח עליה כתשלום שבוצע.', 409);
      }
      const paymentRequestsEnabled = String(settings.PAYMENT_REQUESTS_ENABLED ?? 'FALSE')
        .trim().toUpperCase() !== 'FALSE';
      if (!paymentRequestsEnabled && !isAdminByToken) {
          return Utils.error('בקשות התשלום מושבתות כרגע על ידי מנהל המערכת.', 409);
      }

      // Check if payment already marked
      const ss = Utils.getSS();
      const sheet = ss.getSheetByName(Schema.Sheets.ORDERS);

      // rowIndex is already available from liteData
      const rowIndex = orderIdx + 2; // +1 for header, +1 for 0-index -> +2 total

      if (rowIndex <= 1) return Utils.json({ ok: false, error: 'לא ניתן לעדכן שורה זו (הזמנה לא נמצאה)' });

      // Get headers from the sheet for column index lookup
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const resolveHeaderIndex = (field) => {
          const idx = headers.indexOf(field);
          return idx > -1 ? idx : headers.indexOf(field.replace(/_/g, ''));
      };
      const paymentCompletedColIndex = resolveHeaderIndex('payment_completed') + 1;

      if (paymentCompletedColIndex <= 0) {
          return Utils.error('System Error: Missing Payment Column');
      }

      // Retrieve Driver for Trusted Check
      const driverId = order.driver_id || order.driverid;
      const driversMap = Utils.getDataMap('Drivers', 'driver_id');
      const driverObj = driversMap.get(driverId);
      const targetValue = isAdminByToken ? 'TRUE' : 'WAITING_APPROVAL';

      // Check currentValue without full read
      const currentVal = String(sheet.getRange(rowIndex, paymentCompletedColIndex).getValue() || '').toLowerCase();
      let alreadyPaid = (currentVal === 'true' || currentVal === 'yes' || currentVal === '1');

      if (!alreadyPaid) {
          Utils.queueFirebaseRowSync(sheet, rowIndex);
          sheet.getRange(rowIndex, paymentCompletedColIndex).setValue(targetValue);

          // [NEW] Also update the MAIN status column to stay in sync with the 7-step flow
          const statusColIdx = headers.indexOf('status');
          if (statusColIdx > -1) {
              const newStatus = (targetValue === 'TRUE') ? OrderStatus.PAID : OrderStatus.WAITING_APPROVAL;
              sheet.getRange(rowIndex, statusColIdx + 1).setValue(newStatus);
          }

          // Invalidate cache immediately after write
          Utils.clearCache('Orders');
      }

       // [NEW] Sync to Firebase for real-time dashboard update
       try {
           if (Firebase.isEnabled()) {
               const firebaseSync = Firebase.update(Utils.getFirebaseOrderPath(orderId), {
                   order_id: orderId,
                   payment_completed: targetValue === 'TRUE',
                   payment_status: targetValue.toLowerCase(),
                   payment_reported: true,
                   updated_at: new Date().toISOString(),
                   status: (targetValue === 'TRUE') ? OrderStatus.PAID : OrderStatus.WAITING_APPROVAL,
                   // Include data for real-time notification toasts:
                   driver_name: driverObj?.name || order.driver_name || 'נהג',
                   price: order.price || order.price_val || 'לא ידוע'
               });
               if (!firebaseSync.ok) {
                   Utils.log('WARN', 'OrderProjectionSyncFailed', { orderId, operation: 'payment', error: firebaseSync.error });
                   Firebase.enqueueOrderSync(orderId, 'upsert', firebaseSync.error);
               }
           }
       } catch (e) { Utils.log("WARN", "Firebase Payment Sync Failed", e.toString()); }

      // [CRITICAL FIX]: If payment was already marked, skip sending duplicate notifications
      if (alreadyPaid) {
          Utils.log("INFO", "Payment Already Marked - Skipping duplicate notifications", { orderId });
          return Utils.json({ ok: true, message: 'תשלום כבר אושר בעבר' });
      }

      // -------- LOCK RELEASE --------
      // [FIX C-04] Release lock BEFORE external HTTP notification calls
      // to prevent blocking the entire script for 5-10s per payment.
      try { lock.releaseLock(); } catch (e) { /* already released */ }

      Utils.log("AUDIT", "PaymentMarked", { action: 'PaymentMarked', orderId, status: targetValue, driver: order.driver_name });

      // Notifications are durable background jobs. The payment status is
      // already committed, so the caller should not wait for external APIs.
      if (targetValue === 'TRUE' && driverObj) {
           let queueResult;
           try { queueResult = OrderService._enqueuePaymentNotification({ orderId, order, driver: driverObj }); }
           catch (queueError) {
             Utils.log('ERROR', 'Payment committed but notification could not be queued', { orderId, error: queueError.toString() });
             queueResult = { backend: 'failed', error: queueError.toString() };
           }
           const notificationStatus = queueResult.backend === 'failed' ? 'queue_failed' : queueResult.backend === 'sheet' ? 'queued_fallback' : 'queued';
           return Utils.json({ ok: true, message: 'תשלום אושר בהצלחה', notificationStatus, notificationError: queueResult.error || undefined });
      } else {
          return Utils.json({ ok: true, message: 'בקשת תשלום נשלחה לאישור המנהל' });
      }
    } catch (e) {
      return Utils.json({ ok: false, error: 'שגיאה בסימון תשלום: ' + e.toString() });
    } finally {
      // Safety check in case of unexpected errors before early release
      try { lock.releaseLock(); } catch (e) { }
    }
  },
  };
}

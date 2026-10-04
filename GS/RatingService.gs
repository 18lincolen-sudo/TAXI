/** Public, one-time ride feedback links secured by a per-order random token. */
const RideRatingService = {
  _getTokenSheet: () => {
    const ss = Utils.getSS();
    let sheet = ss.getSheetByName(Schema.Sheets.RIDE_RATING_TOKENS);
    if (!sheet) {
      sheet = ss.insertSheet(Schema.Sheets.RIDE_RATING_TOKENS);
      sheet.getRange(1, 1, 1, Schema.Columns.RideRatingTokens.length).setValues([Schema.Columns.RideRatingTokens]);
      sheet.setFrozenRows(1);
    } else {
      Utils.ensureHeaders(Schema.Sheets.RIDE_RATING_TOKENS, Schema.Columns.RideRatingTokens);
    }
    return sheet;
  },

  issueToken: (orderId) => {
    const cleanOrderId = String(orderId || '').trim();
    if (!cleanOrderId) return '';
    try {
      const sheet = RideRatingService._getTokenSheet();
      const values = sheet.getDataRange().getValues();
      const headers = values[0].map(Utils.normalizeHeader);
      const orderCol = headers.indexOf('order_id');
      const tokenCol = headers.indexOf('rating_token');
      const ratedCol = headers.indexOf('rated_at');
      const rowIndex = values.findIndex((row, i) => i > 0 && Utils.compareIds(row[orderCol], cleanOrderId));
      if (rowIndex > 0) {
        if (values[rowIndex][ratedCol]) return '';
        return String(values[rowIndex][tokenCol] || '');
      }

      const token = Utils.generateSalt(40);
      if (!Utils.appendRowWithRetry(sheet, [cleanOrderId, token, Utils.now(), ''])) return '';
      return token;
    } catch (error) {
      Utils.log('ERROR', 'RideRatingTokenIssueFailed', { orderId: cleanOrderId, error: error.toString() });
      return '';
    }
  },

  submit: (payload) => {
    const orderId = String(payload.orderId || payload.order_id || '').trim();
    const token = String(payload.ratingToken || payload.rating_token || '').trim();
    const rating = Number(payload.rating);
    const comment = String(payload.comment || '').trim().slice(0, 1000);
    if (!orderId || !token || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return Utils.error('A valid feedback link and a score from 1 to 5 are required.');
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(CONSTANTS.LOCK_SHORT)) return Utils.error('System busy. Please try again.', 503);
    let driverId = '';
    try {
      const ss = Utils.getSS();
      const tokenSheet = RideRatingService._getTokenSheet();
      const tokenRows = tokenSheet.getDataRange().getValues();
      const tokenHeaders = tokenRows[0].map(Utils.normalizeHeader);
      const tokenCol = name => tokenHeaders.indexOf(name);
      const tokenRowIndex = tokenRows.findIndex((row, i) => i > 0 && Utils.compareIds(row[tokenCol('order_id')], orderId));
      if (tokenRowIndex < 1 || String(tokenRows[tokenRowIndex][tokenCol('rating_token')] || '') !== token) {
        return Utils.error('Invalid feedback link.', 403);
      }
      if (tokenRows[tokenRowIndex][tokenCol('rated_at')]) return Utils.error('Feedback has already been submitted.');

      const ordersSheet = ss.getSheetByName(Schema.Sheets.ORDERS);
      const headers = ordersSheet.getRange(1, 1, 1, ordersSheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
      const col = name => headers.indexOf(name);
      const values = ordersSheet.getDataRange().getValues();
      const rowIndex = values.findIndex((row, i) => i > 0 && Utils.compareIds(row[col('order_id')], orderId));
      if (rowIndex < 1) return Utils.error('Ride not found.', 404);

      const orderRow = values[rowIndex];
      if (Utils.normalizeStatus(orderRow[col('status')]) !== OrderStatus.COMPLETED) {
        return Utils.error('Feedback is available after the ride is completed.');
      }

      driverId = String(orderRow[col('driver_id')] || '').trim();
      const ratingsSheet = ss.getSheetByName(Schema.Sheets.RATINGS);
      if (!ratingsSheet) return Utils.error('Ratings sheet is not configured.', 500);
      const ratingRows = ratingsSheet.getDataRange().getValues();
      const ratingHeaders = (ratingRows[0] || []).map(Utils.normalizeHeader);
      const orderIdCol = ratingHeaders.indexOf('order_id');
      if (orderIdCol >= 0 && ratingRows.slice(1).some(row => Utils.compareIds(row[orderIdCol], orderId))) {
        tokenSheet.getRange(tokenRowIndex + 1, tokenCol('rated_at') + 1).setValue(Utils.now());
        return Utils.error('Feedback has already been submitted.');
      }

      if (!Utils.appendRowWithRetry(ratingsSheet, [
        `RAT-${orderId}`, orderId, driverId, rating, comment, Utils.now()
      ])) return Utils.error('Could not save feedback. Please try again.');

      tokenSheet.getRange(tokenRowIndex + 1, tokenCol('rated_at') + 1).setValue(Utils.now());
      SpreadsheetApp.flush();
      Utils.clearCache(Schema.Sheets.RATINGS);
      Utils.clearCache(Schema.Sheets.DRIVERS);
    } finally {
      lock.releaseLock();
    }

    try {
      if (driverId) {
        const ratings = Utils.getData(Schema.Sheets.RATINGS, false, 10000)
          .filter(row => String(row.driver_id || '').trim() === driverId)
          .map(row => Number(row.rating))
          .filter(value => Number.isInteger(value) && value >= 1 && value <= 5);
        const driver = Utils.getDataMap(Schema.Sheets.DRIVERS, 'driver_id').get(driverId);
        if (driver && ratings.length) {
          const sheet = Utils.getSS().getSheetByName(Schema.Sheets.DRIVERS);
          const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(Utils.normalizeHeader);
          const averageColumn = headers.indexOf('average_rating');
          const totalColumn = headers.indexOf('total_ratings');
          const average = Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2));
          const driverIdColumn = headers.indexOf('driver_id');
          const driverData = sheet.getDataRange().getValues();
          const driverRowIndex = driverIdColumn >= 0
            ? driverData.findIndex((row, index) => index > 0 && Utils.compareIds(row[driverIdColumn], driverId)) + 1
            : 0;
          if (driverRowIndex > 1) Utils.queueFirebaseRowSync(sheet, driverRowIndex);
          if (driverRowIndex > 1 && averageColumn >= 0) sheet.getRange(driverRowIndex, averageColumn + 1).setValue(average);
          if (driverRowIndex > 1 && totalColumn >= 0) sheet.getRange(driverRowIndex, totalColumn + 1).setValue(ratings.length);
          if (driverRowIndex > 1) {
            Utils.clearCache(Schema.Sheets.DRIVERS);
            Utils.syncFirebaseRow(sheet, driverRowIndex);
          }
          if (driverRowIndex <= 1) Utils.log('WARN', 'RatingAverageDriverRowMissing', { driverId });
        }
      }
    } catch (error) {
      Utils.log('WARN', 'RatingAverageUpdateFailed', { driverId, error: error.toString() });
    }

    return Utils.json({ ok: true });
  }
};

/**
 * qr-manager.js
 * ============================================================
 * QR Code Management
 * ============================================================
 */

const qrcode = require('qrcode');

class QRManager {
    constructor(logger) {
        this.logger = logger;
        this.qrCodes = {};
        this.qrTimestamps = {};
        this.QR_EXPIRY = 60000; // 1 minute
    }

    /**
     * Set QR code for a role
     */
    setQR(role, qrValue) {
        this.qrCodes[role] = qrValue;
        this.qrTimestamps[role] = Date.now();
        this.logger.debug(`QR set for ${role}`);
    }

    /**
     * Get QR code for a role
     */
    getQR(role) {
        const qr = this.qrCodes[role];
        const timestamp = this.qrTimestamps[role];

        if (!qr) return null;

        // Check if expired
        if (Date.now() - timestamp > this.QR_EXPIRY) {
            delete this.qrCodes[role];
            delete this.qrTimestamps[role];
            return null;
        }

        return qr;
    }

    /**
     * Generate QR code image
     */
    async generateQRImage(qrValue) {
        try {
            return await qrcode.toDataURL(qrValue);
        } catch (err) {
            this.logger.error('Failed to generate QR image', { error: err.message });
            throw err;
        }
    }

    /**
     * Generate QR code buffer (PNG)
     */
    async generateQRBuffer(qrValue) {
        try {
            return await qrcode.toBuffer(qrValue);
        } catch (err) {
            this.logger.error('Failed to generate QR buffer', { error: err.message });
            throw err;
        }
    }

    /**
     * Clear QR for a role
     */
    clearQR(role) {
        delete this.qrCodes[role];
        delete this.qrTimestamps[role];
    }

    /**
     * Clear all QR codes
     */
    clearAll() {
        this.qrCodes = {};
        this.qrTimestamps = {};
    }

    /**
     * Get QR status for all roles
     */
    getStatus() {
        const status = {};
        for (const role of Object.keys(this.qrCodes)) {
            const qr = this.getQR(role);
            status[role] = {
                present: !!qr,
                timestamp: this.qrTimestamps[role]
            };
        }
        return status;
    }
}

module.exports = QRManager;

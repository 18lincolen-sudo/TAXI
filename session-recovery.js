/**
 * session-recovery.js
 * ============================================================
 * Automatic Session Recovery & Reconnection Management
 * ============================================================
 */

class SessionRecovery {
    constructor(sessionManager, config, logger) {
        this.sessionManager = sessionManager;
        this.config = config;
        this.logger = logger;
        this.recoveryInterval = null;
        this.lastRecoveryAttempt = {};
        this.maxConsecutiveFailures = 5;
        this.failureCount = {};

        // Initialize failure counters
        for (const role of ['dispatcher', 'driver', 'passenger']) {
            this.failureCount[role] = 0;
        }
    }

    /**
     * Initialize recovery system
     */
    async initialize() {
        this.logger.info('✅ Session Recovery initialized');
        this.startRecoveryLoop();
    }

    /**
     * Start recovery loop
     */
    startRecoveryLoop() {
        this.recoveryInterval = setInterval(() => {
            this._checkAndRecover();
        }, this.config.SESSION_RECOVERY_INTERVAL || 300000);

        this.logger.info('🔄 Recovery loop started');
    }

    /**
     * Check and recover disconnected sessions
     */
    async _checkAndRecover() {
        try {
            const sessions = this.sessionManager.getAllSessions();

            for (const [role, session] of Object.entries(sessions)) {
                // Skip if already connected
                if (session.connected || session.connecting) {
                    this.failureCount[role] = 0;
                    continue;
                }

                // Check if too many failures
                if (this.failureCount[role] >= this.maxConsecutiveFailures) {
                    this.logger.warn(`❌ [${role}] Too many recovery failures. Skipping.`);
                    continue;
                }

                // Check if enough time has passed since last attempt
                const lastAttempt = this.lastRecoveryAttempt[role] || 0;
                const timeSinceLastAttempt = Date.now() - lastAttempt;
                const minimumWaitTime = 30000 * (this.failureCount[role] + 1); // Exponential backoff

                if (timeSinceLastAttempt < minimumWaitTime) {
                    continue;
                }

                this.logger.info(`🔄 [${role}] Attempting recovery...`);
                this.lastRecoveryAttempt[role] = Date.now();

                try {
                    await this.sessionManager.initializeSession(role);
                    this.failureCount[role] = 0;
                    this.logger.info(`✅ [${role}] Recovery successful`);
                } catch (err) {
                    this.failureCount[role]++;
                    this.logger.error(`❌ [${role}] Recovery failed`, { error: err.message, attempt: this.failureCount[role] });
                }
            }
        } catch (err) {
            this.logger.error('Recovery loop error', { error: err.message });
        }
    }

    /**
     * Force recovery of specific role
     */
    async forceRecover(role) {
        try {
            this.logger.info(`🔄 Forcing recovery for ${role}...`);
            this.failureCount[role] = 0;
            this.lastRecoveryAttempt[role] = 0;
            await this.sessionManager.resetSession(role);
            this.logger.info(`✅ ${role} force recovery successful`);
            return { ok: true, message: `${role} recovery initiated` };
        } catch (err) {
            this.logger.error(`Failed to force recover ${role}`, { error: err.message });
            return { ok: false, error: err.message };
        }
    }

    /**
     * Get recovery status
     */
    getStatus() {
        const status = {};
        for (const role of ['dispatcher', 'driver', 'passenger']) {
            status[role] = {
                failures: this.failureCount[role],
                lastAttempt: this.lastRecoveryAttempt[role],
                maxConsecutiveFailures: this.maxConsecutiveFailures
            };
        }
        return status;
    }

    /**
     * Reset recovery state for role
     */
    resetRecoveryState(role) {
        this.failureCount[role] = 0;
        this.lastRecoveryAttempt[role] = 0;
    }

    /**
     * Stop recovery loop
     */
    stop() {
        if (this.recoveryInterval) {
            clearInterval(this.recoveryInterval);
            this.logger.info('✅ Recovery loop stopped');
        }
    }
}

module.exports = SessionRecovery;

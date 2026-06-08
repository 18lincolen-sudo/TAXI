/**
 * health-check.js
 * ============================================================
 * System Health Monitoring & Diagnostics
 * ============================================================
 */

class HealthCheck {
    constructor(sessionManager, config, logger) {
        this.sessionManager = sessionManager;
        this.config = config;
        this.logger = logger;
        this.healthHistory = [];
        this.monitoringInterval = null;
    }

    /**
     * Start health monitoring
     */
    startMonitoring() {
        this.monitoringInterval = setInterval(async () => {
            try {
                const health = await this.runFullDiagnostics();
                this.healthHistory.push(health);

                // Keep last 288 checks (1 day at 5-minute intervals)
                if (this.healthHistory.length > 288) {
                    this.healthHistory.shift();
                }
            } catch (err) {
                this.logger.error('Health check error', { error: err.message });
            }
        }, this.config.HEALTH_CHECK_INTERVAL || 30000);

        this.logger.info('✅ Health monitoring started');
    }

    /**
     * Stop health monitoring
     */
    stopMonitoring() {
        if (this.monitoringInterval) {
            clearInterval(this.monitoringInterval);
            this.logger.info('✅ Health monitoring stopped');
        }
    }

    /**
     * Get current health status
     */
    getStatus() {
        const sessions = this.sessionManager.getAllSessions();
        const anyConnected = Object.values(sessions).some(s => s.connected);
        const allConnected = Object.values(sessions).every(s => s.connected);

        let queueSize = 0;
        let messageCount = 0;
        let errorCount = 0;

        for (const session of Object.values(sessions)) {
            queueSize += session.queueDepth || 0;
            messageCount += session.messageCount || 0;
            errorCount += session.errorCount || 0;
        }

        return {
            healthy: anyConnected,
            allConnected,
            uptime: Math.round(process.uptime()),
            timestamp: new Date().toISOString(),
            sessions,
            stats: {
                queueSize,
                messageCount,
                errorCount,
                errorRate: messageCount > 0 ? ((errorCount / messageCount) * 100).toFixed(2) + '%' : '0%'
            },
            memory: {
                used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
                total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024)
            }
        };
    }

    /**
     * Run full diagnostics
     */
    async runFullDiagnostics() {
        const diagnostics = {
            timestamp: new Date().toISOString(),
            system: {
                uptime: Math.round(process.uptime()),
                memory: {
                    used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
                    total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
                    external: Math.round(process.memoryUsage().external / 1024 / 1024)
                },
                nodeVersion: process.version,
                platform: process.platform,
                arch: process.arch
            },
            sessions: {},
            connectivity: {},
            issues: [],
            warnings: []
        };

        try {
            // Session diagnostics
            const sessions = this.sessionManager.getAllSessions();
            for (const [role, session] of Object.entries(sessions)) {
                diagnostics.sessions[role] = {
                    connected: session.connected,
                    connecting: session.connecting,
                    userId: session.userId,
                    queueDepth: session.queueDepth,
                    messageCount: session.messageCount,
                    errorCount: session.errorCount
                };

                if (!session.connected && !session.connecting) {
                    diagnostics.issues.push(`${role} session disconnected`);
                }

                if (session.queueDepth > 50) {
                    diagnostics.warnings.push(`${role} queue depth exceeds 50`);
                }

                if (session.errorCount > session.messageCount * 0.1) {
                    diagnostics.warnings.push(`${role} error rate above 10%`);
                }
            }

            // Connectivity diagnostics
            try {
                const internetCheck = await this._checkInternet();
                diagnostics.connectivity.internet = internetCheck;
                if (!internetCheck.ok) {
                    diagnostics.issues.push('Internet connectivity problem');
                }
            } catch (err) {
                diagnostics.connectivity.internet = { ok: false, error: err.message };
                diagnostics.issues.push('Internet check failed');
            }

            // MongoDB connectivity (if configured)
            if (this.config.MONGO_URI) {
                try {
                    const mongoCheck = await this._checkMongoDB();
                    diagnostics.connectivity.mongodb = mongoCheck;
                    if (!mongoCheck.ok) {
                        diagnostics.issues.push('MongoDB connectivity problem');
                    }
                } catch (err) {
                    diagnostics.connectivity.mongodb = { ok: false, error: err.message };
                    diagnostics.issues.push('MongoDB check failed');
                }
            }

        } catch (err) {
            this.logger.error('Diagnostics error', { error: err.message });
            diagnostics.issues.push(`Diagnostics failed: ${err.message}`);
        }

        diagnostics.healthy = diagnostics.issues.length === 0;
        diagnostics.critical = diagnostics.issues.length > 0;

        return diagnostics;
    }

    /**
     * Check internet connectivity
     */
    async _checkInternet() {
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000);

            const response = await fetch('https://www.google.com', {
                method: 'HEAD',
                signal: controller.signal
            });

            clearTimeout(timeout);

            return {
                ok: response.ok,
                statusCode: response.status,
                latency: 'checked'
            };
        } catch (err) {
            return {
                ok: false,
                error: err.message
            };
        }
    }

    /**
     * Check MongoDB connectivity
     */
    async _checkMongoDB() {
        try {
            const { MongoClient } = require('mongodb');
            const client = new MongoClient(this.config.MONGO_URI, {
                serverSelectionTimeoutMS: 5000
            });

            await client.connect();
            const admin = client.admin();
            const ping = await admin.ping();
            await client.close();

            return {
                ok: ping.ok === 1,
                statusCode: 200
            };
        } catch (err) {
            return {
                ok: false,
                error: err.message
            };
        }
    }

    /**
     * Get diagnostics history
     */
    getHistory(limit = 100) {
        return this.healthHistory.slice(-limit);
    }

    /**
     * Get recent issues
     */
    getRecentIssues(limit = 100) {
        const issues = [];
        for (const check of this.healthHistory.slice(-limit)) {
            if (check.issues && check.issues.length > 0) {
                issues.push({
                    timestamp: check.timestamp,
                    issues: check.issues
                });
            }
        }
        return issues;
    }
}

module.exports = HealthCheck;

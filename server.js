/**
 * server.js
 * ============================================================
 * Production-Grade Express + WebSocket Server
 * Taxi Bridge Multi-Bot System
 * ============================================================
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createServer } = require('http');
const path = require('path');
const fs = require('fs');
const rateLimit = require('express-rate-limit');

// Import WebSocket library
const WebSocket = require('ws');
const { WebSocketServer } = WebSocket;

const SessionManager = require('./session-manager');
const QRManager = require('./qr-manager');
const WebSocketManager = require('./websocket-manager');
const HealthCheck = require('./health-check');
const SessionRecovery = require('./session-recovery');

const bodyParser = require('body-parser');

// ============================================================
// CONFIGURATION
// ============================================================

const CONFIG = {
    PORT: process.env.PORT || 3000,
    NODE_ENV: process.env.NODE_ENV || 'development',
    BRIDGE_API_KEY: process.env.BRIDGE_API_KEY || 'dev_key',
    MONGO_URI: process.env.MONGODB_URI || process.env.MONGO_URI || '',
    CORS_ORIGINS: (process.env.CORS_ORIGINS || 'https://admenachem-il.netlify.app,https://taxi-pro-il.netlify.app,https://taxipro-il.netlify.app,http://localhost:5173,http://localhost:3000')
        .split(',')
        .map(s => s.trim()),
    MAX_TEXT_LENGTH: 4096,
    RETRY_ATTEMPTS: 3,
    RETRY_BASE_DELAY: 1500,
    CONCURRENCY_LIMIT: 5,
    HEALTH_CHECK_INTERVAL: 30000,
    QR_EXPIRY_TIME: 60000,
    SESSION_RECOVERY_INTERVAL: 300000
};

// ============================================================
// LOGGER
// ============================================================

class Logger {
    static log(level, message, data = {}) {
        const timestamp = new Date().toISOString();
        const prefix = `[${timestamp}] [${level}]`;
        console.log(`${prefix} ${message}`, data && Object.keys(data).length > 0 ? data : '');
    }

    static info(message, data) { this.log('INFO', message, data); }
    static error(message, data) { console.error(`[ERROR] ${message}`, data); }
    static warn(message, data) { console.warn(`[WARN] ${message}`, data); }
    static debug(message, data) { if (CONFIG.NODE_ENV === 'development') this.log('DEBUG', message, data); }
}

// ============================================================
// STARTUP VALIDATION (non-leaking)
// ============================================================

/**
 * Validates critical environment variables at boot.
 * Logs missing variable NAMES only – never values – so secrets
 * never appear in Render logs / container output.
 */
function validateStartupConfig() {
    const required = [
        'BRIDGE_API_KEY',   // Shared secret for API auth
        'CORS_ORIGINS',     // Comma-separated list of allowed origins
        'PORT'              // HTTP port
    ];
    const recommended = [
        'MONGODB_URI',      // Session persistence (falls back to in-memory if missing)
        'GAS_SCRIPT_URL',   // Google Apps Script endpoint for proxied actions
        'RENDER_URL'        // Self URL for keep-alive pings
    ];

    const missing = required.filter(k => !process.env[k] || String(process.env[k]).trim() === '');
    const softMissing = recommended.filter(k => !process.env[k] || String(process.env[k]).trim() === '');

    if (missing.length > 0) {
        Logger.error('🚨 Missing REQUIRED environment variables (set them in Render dashboard):', {
            missing
        });
        // Soft-fail in development so the server still boots for local testing.
        // In production, exit so Render restarts with a healthy signal.
        if (CONFIG.NODE_ENV === 'production') {
            Logger.error('Refusing to start in production mode without required env vars.');
            process.exit(1);
        }
    } else {
        Logger.info('✅ All required environment variables present');
    }

    if (softMissing.length > 0) {
        Logger.warn('⚠️  Optional environment variables not set (features will degrade gracefully):', {
            missing: softMissing
        });
    }

    if (CONFIG.BRIDGE_API_KEY === 'dev_key' && CONFIG.NODE_ENV === 'production') {
        Logger.error('🚨 BRIDGE_API_KEY is using the default dev value in production! Set a strong key.');
        process.exit(1);
    }
}

validateStartupConfig();

// ============================================================
// INITIALIZE MANAGERS
// ============================================================

const sessionManager = new SessionManager(CONFIG, Logger);
const qrManager = new QRManager(Logger);
const wsManager = new WebSocketManager(Logger);
const healthCheck = new HealthCheck(sessionManager, CONFIG, Logger);
const sessionRecovery = new SessionRecovery(sessionManager, CONFIG, Logger);

// ============ HOOK: QR Updates ============
// When sessionManager generates QR, update qrManager and notify WebSocket clients
const originalInitSession = sessionManager.initializeSession.bind(sessionManager);
sessionManager.initializeSession = async function(role) {
    await originalInitSession(role);
    
    // Monitor for QR updates in the session
    const monitor = setInterval(() => {
        const state = this.sessionStates[role];
        if (!state) {
            clearInterval(monitor);
            return;
        }
        
        if (state.qr && !state.qrDataUrl) {
            // Generate QR image for dashboard
            qrManager.setQR(role, state.qr);
            
            // Generate data URL asynchronously
            (async () => {
                try {
                    const dataUrl = await qrManager.generateQRImage(state.qr);
                    state.qrDataUrl = dataUrl;
                } catch (err) {
                    Logger.debug('QR image generation failed', { role, error: err.message });
                }
            })();
            
            // Notify WebSocket clients
            wsManager.broadcastQR(role);
        }
        
        if (state.connected !== (this.lastConnectedState && this.lastConnectedState[role])) {
            this.lastConnectedState = this.lastConnectedState || {};
            this.lastConnectedState[role] = state.connected;
            wsManager.broadcastConnectionChange(role, state.connected);
        }
    }, 1000);
};

// ============================================================
// EXPRESS SETUP
// ============================================================

const app = express();
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });

app.set('trust proxy', 1);
app.use(cors({ origin: CONFIG.CORS_ORIGINS }));
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================
// MIDDLEWARE
// ============================================================

// Logging Middleware
app.use((req, res, next) => {
    if (!['/health', '/status', '/ws'].includes(req.path)) {
        Logger.debug(`${req.method} ${req.path}`, { ip: req.ip });
    }
    next();
});

// API Key Authentication
const authenticate = (req, res, next) => {
    const apiKey = req.headers['x-api-key'] ||
                   req.headers['authorization'] ||
                   req.query.key ||
                   req.body?.apiKey || '';

    const cleanKey = apiKey.startsWith('Bearer ') ? apiKey.substring(7) : apiKey;

    if (String(cleanKey).trim() !== String(CONFIG.BRIDGE_API_KEY).trim()) {
        Logger.warn('Unauthorized API request', { path: req.path, ip: req.ip });
        return res.status(403).json({
            ok: false,
            error: 'Invalid API Key'
        });
    }

    next();
};

// Rate Limiter
const limiter = rateLimit({
    windowMs: 60000,
    max: 300,
    message: { ok: false, error: 'Rate limit exceeded' }
});

// ============================================================
// WEBSOCKET
// ============================================================

wsManager.initialize(wss, sessionManager, qrManager, CONFIG, Logger);

// ============================================================
// ROUTES — PUBLIC (NO AUTH)
// ============================================================

/**
 * Health Check — Used by Render
 */
app.get('/health', (req, res) => {
    const health = healthCheck.getStatus();
    res.status(health.healthy ? 200 : 503).json(health);
});

/**
 * QR Display Page — Simple HTML with auto-refresh
 */
app.get('/qr', limiter, async (req, res) => {
    const role = req.query.role || 'dispatcher';

    const session = sessionManager.getSession(role);
    if (!session) {
        return res.status(404).json({ ok: false, error: `Role "${role}" not found` });
    }

    if (session.connected) {
        return res.send(`
            <html>
            <head><title>QR - ${role}</title></head>
            <body style="font-family:sans-serif;text-align:center;padding:40px;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);min-height:100vh">
                <div style="background:white;padding:40px;border-radius:10px;max-width:500px;margin:0 auto;box-shadow:0 10px 25px rgba(0,0,0,0.2)">
                    <h2 style="color:green;margin:0">✅ Connected</h2>
                    <p style="color:#666;margin:10px 0">Role: <strong>${role}</strong></p>
                    <p style="color:#666">No QR code needed — already authenticated.</p>
                    <button onclick="location.reload()" style="padding:10px 20px;background:#667eea;color:white;border:none;border-radius:5px;cursor:pointer">Refresh</button>
                </div>
            </body>
            </html>
        `);
    }

    const qr = qrManager.getQR(role);
    if (!qr) {
        return res.send(`
            <html>
            <head><meta http-equiv="refresh" content="3"><title>QR - ${role}</title></head>
            <body style="font-family:sans-serif;text-align:center;padding:40px;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);min-height:100vh">
                <div style="background:white;padding:40px;border-radius:10px;max-width:500px;margin:0 auto;box-shadow:0 10px 25px rgba(0,0,0,0.2)">
                    <h2>⏳ Generating QR...</h2>
                    <p style="color:#666">Page refreshing in 3 seconds...</p>
                </div>
            </body>
            </html>
        `);
    }

    return res.send(`
        <html>
        <head><meta http-equiv="refresh" content="30"><title>QR - ${role}</title></head>
        <body style="font-family:sans-serif;text-align:center;padding:40px;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);min-height:100vh">
            <div style="background:white;padding:40px;border-radius:10px;max-width:500px;margin:0 auto;box-shadow:0 10px 25px rgba(0,0,0,0.2)">
                <h2>📱 Scan QR Code</h2>
                <p style="color:#666;font-weight:bold">Role: ${role}</p>
                <img src="data:image/png;base64,${qr.toBuffer().toString('base64')}" style="max-width:300px;border:4px solid #333;border-radius:8px;margin:20px 0"/>
                <p style="color:#999;font-size:12px">Auto-refreshes every 30 seconds</p>
                <hr>
                <div>
                    <a href="/qr?role=dispatcher" style="margin:0 10px;text-decoration:none;color:#667eea">dispatcher</a>
                    <a href="/qr?role=driver" style="margin:0 10px;text-decoration:none;color:#667eea">driver</a>
                    <a href="/qr?role=passenger" style="margin:0 10px;text-decoration:none;color:#667eea">passenger</a>
                </div>
            </div>
        </body>
        </html>
    `);
});

/**
 * API QR Image Endpoint — Returns PNG
 */
app.get('/api/qr/image', limiter, async (req, res) => {
    const role = req.query.role || 'dispatcher';
    const qr = qrManager.getQR(role);

    if (!qr) {
        return res.status(404).json({ ok: false, error: 'QR not available' });
    }

    try {
        const buffer = await qr.toBuffer();
        res.set('Content-Type', 'image/png');
        res.set('Cache-Control', 'no-cache');
        res.send(buffer);
    } catch (err) {
        Logger.error('QR image generation failed', { role, error: err.message });
        res.status(500).json({ ok: false, error: 'Failed to generate QR image' });
    }
});

// ============================================================
// ROUTES — PROTECTED (REQUIRE API KEY)
// ============================================================

/**
 * Get All Sessions Status
 */
app.get('/api/sessions', authenticate, (req, res) => {
    const sessions = sessionManager.getAllSessions();
    res.json({
        ok: true,
        data: sessions
    });
});

/**
 * Get Single Session Status
 */
app.get('/api/sessions/:role', authenticate, (req, res) => {
    const role = req.params.role;
    const session = sessionManager.getSession(role);

    if (!session) {
        return res.status(404).json({ ok: false, error: 'Session not found' });
    }

    res.json({
        ok: true,
        data: session
    });
});

/**
 * Send Message
 */
app.post('/api/send-message', limiter, authenticate, async (req, res) => {
    const { jid, text, role } = req.body || {};

    if (!jid || !text) {
        return res.status(400).json({ ok: false, error: 'Missing jid or text' });
    }

    if (text.length > CONFIG.MAX_TEXT_LENGTH) {
        return res.status(400).json({ ok: false, error: `Text exceeds ${CONFIG.MAX_TEXT_LENGTH} characters` });
    }

    try {
        const result = await sessionManager.sendMessage(role, jid, text);
        res.json(result);
    } catch (err) {
        Logger.error('Send message error', { jid, role, error: err.message });
        res.status(500).json({ ok: false, error: err.message });
    }
});

/**
 * Broadcast Message
 */
app.post('/api/broadcast', limiter, authenticate, async (req, res) => {
    const { jids, text, role } = req.body || {};

    if (!Array.isArray(jids) || jids.length === 0) {
        return res.status(400).json({ ok: false, error: 'jids must be a non-empty array' });
    }

    if (!text || text.length > CONFIG.MAX_TEXT_LENGTH) {
        return res.status(400).json({ ok: false, error: 'Invalid text' });
    }

    try {
        const results = await sessionManager.broadcastMessage(role, jids, text);
        res.json({
            ok: true,
            successCount: results.filter(r => r.ok).length,
            failureCount: results.filter(r => !r.ok).length,
            details: results
        });
    } catch (err) {
        Logger.error('Broadcast error', { error: err.message });
        res.status(500).json({ ok: false, error: err.message });
    }
});

/**
 * Reset Session (Logout & Rescan QR)
 */
app.post('/api/reset-session', authenticate, async (req, res) => {
    const { role } = req.body || {};

    if (!role) {
        return res.status(400).json({ ok: false, error: 'Missing role' });
    }

    try {
        await sessionManager.resetSession(role);
        res.json({ ok: true, message: `Session ${role} reset. Rescan QR to reconnect.` });
    } catch (err) {
        Logger.error('Reset session error', { role, error: err.message });
        res.status(500).json({ ok: false, error: err.message });
    }
});

/**
 * Logout Session (Clear Everything)
 */
app.post('/api/logout', authenticate, async (req, res) => {
    const { role } = req.body || {};

    if (!role) {
        return res.status(400).json({ ok: false, error: 'Missing role' });
    }

    try {
        await sessionManager.logout(role);
        res.json({ ok: true, message: `Session ${role} logged out.` });
    } catch (err) {
        Logger.error('Logout error', { role, error: err.message });
        res.status(500).json({ ok: false, error: err.message });
    }
});

/**
 * Get Health Diagnostics
 */
app.get('/api/health/diagnostics', authenticate, async (req, res) => {
    try {
        const diagnostics = await healthCheck.runFullDiagnostics();
        res.json({
            ok: true,
            data: diagnostics
        });
    } catch (err) {
        Logger.error('Diagnostics error', { error: err.message });
        res.status(500).json({ ok: false, error: err.message });
    }
});

/**
 * Get Session Logs
 */
app.get('/api/logs/:role', authenticate, (req, res) => {
    const role = req.params.role;
    const logs = sessionManager.getSessionLogs(role);

    res.json({
        ok: true,
        role,
        logs: logs || []
    });
});

// ============================================================
// ERROR HANDLING
// ============================================================

app.use((err, req, res, next) => {
    Logger.error('Unhandled error', { error: err.message, path: req.path });
    res.status(500).json({
        ok: false,
        error: 'Internal Server Error'
    });
});

app.use((req, res) => {
    res.status(404).json({
        ok: false,
        error: 'Endpoint not found'
    });
});

// ============================================================
// STARTUP
// ============================================================

async function start() {
    try {
        // Initialize Session Manager
        await sessionManager.initialize();
        Logger.info('✅ Session Manager initialized');

        // Initialize Session Recovery
        await sessionRecovery.initialize();
        Logger.info('✅ Session Recovery initialized');

        // Start Health Check
        healthCheck.startMonitoring();
        Logger.info('✅ Health monitoring started');

        // Start HTTP Server
        httpServer.listen(CONFIG.PORT, () => {
            Logger.info(`🚀 Server running on port ${CONFIG.PORT}`);
            Logger.info(`📊 Dashboard: http://localhost:${CONFIG.PORT}/dashboard.html`);
            Logger.info(`🔗 WebSocket: ws://localhost:${CONFIG.PORT}/ws`);
        });

    } catch (err) {
        Logger.error('Failed to start server', { error: err.message });
        process.exit(1);
    }
}

// ============================================================
// GRACEFUL SHUTDOWN
// ============================================================

process.on('SIGINT', async () => {
    Logger.info('Shutting down gracefully...');
    
    try {
        healthCheck.stopMonitoring();
        sessionRecovery.stop();
        await sessionManager.shutdown();
        httpServer.close(() => {
            Logger.info('✅ Server shut down');
            process.exit(0);
        });
    } catch (err) {
        Logger.error('Shutdown error', { error: err.message });
        process.exit(1);
    }
});

process.on('SIGTERM', () => {
    process.emit('SIGINT');
});

// ============================================================
// RUN
// ============================================================

if (require.main === module) {
    start();
}

module.exports = { app, httpServer, CONFIG, Logger, sessionManager, qrManager, wsManager };

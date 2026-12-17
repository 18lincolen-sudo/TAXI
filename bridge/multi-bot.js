require('dotenv').config();
const {
    makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateMessageIDV2
} = require('@whiskeysockets/baileys');
const {
    sendQueuedMessage,
    prepareQueuedMessage
} = require('./rating-url-button');
const { MongoClient } = require('mongodb');
const { useMongoDBAuthState } = require('./mongo-auth-state');
const { clearSessionAuthState } = require('./session-storage');
const { getSafeSendError } = require('./safe-send-error');
const { parseCorsOrigins } = require('./cors-config');
const {
    claimVerifiedSession,
    createSession,
    createOtpSession,
    deletePendingSession,
    ensureIndexes,
    getDirectSenderPhone,
    getOwnPhone,
    getStatus,
    parseInboundAuthText,
    resolveWhatsAppJid,
    verifyApprovalLink,
    verifyOtpCode,
    verifyIncomingMessage
} = require('./whatsapp-auth');

const express = require('express');
const cors = require('cors');
const qrcodeTerminal = require('qrcode-terminal');
const qrcode = require('qrcode');
const rateLimit = require('express-rate-limit');
const PINO = require('pino');
const path = require('path');
const fs = require('fs');

// ==============================================
// CONFIGURATION
// ==============================================

const BRIDGE_API_KEY = process.env.BRIDGE_API_KEY;
if (!BRIDGE_API_KEY) {
    console.error('\n❌ FATAL: BRIDGE_API_KEY environment variable is required.\n');
    process.exit(1);
}

const MONGO_URI = process.env.MONGODB_URI || process.env.MONGO_URI || '';
if (!MONGO_URI) {
    console.warn('\n⚠️ WARNING: Neither MONGODB_URI nor MONGO_URI provided. Using local filesystem for sessions.\n');
}


// SESSION_DIR: על Render זה /data/sessions (persistent disk)
// מקומית: ./sessions
const SESSION_DIR = process.env.SESSION_DIR
    ? path.resolve(process.env.SESSION_DIR)
    : path.join(__dirname, 'sessions');

// ודא שהתיקייה קיימת
if (!fs.existsSync(SESSION_DIR)) {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    console.log(`📁 Created session directory: ${SESSION_DIR}`);
}

console.log(`📁 Sessions will be stored in: ${SESSION_DIR}`);

const CONFIG = {
    PORT: process.env.PORT || 3000,
    BRIDGE_API_KEY: BRIDGE_API_KEY,
    MONGO_URI: MONGO_URI,
    GAS_SCRIPT_URL: process.env.GAS_SCRIPT_URL || '',
    RENDER_URL: process.env.RENDER_URL || '', // URL used for self-pings
    CORS_ORIGINS: parseCorsOrigins(process.env.CORS_ORIGINS),
    ENABLE_RATING_URL_BUTTON: process.env.ENABLE_RATING_URL_BUTTON === 'true',
    MAX_TEXT_LENGTH: 4096,
    RETRY: { ATTEMPTS: 3, BASE_DELAY: 1500 },
    CONCURRENCY_LIMIT: 3
};


const ROLES = {
    DISPATCHER: 'dispatcher',
    DRIVER: 'driver',
    PASSENGER: 'passenger'
};

function getConfiguredRoleNumber(role) {
    if (role === ROLES.DRIVER) return process.env.WHATSAPP_BOT_NUMBER_DRIVER || '';
    if (role === ROLES.PASSENGER) return process.env.WHATSAPP_BOT_NUMBER_PASSENGER || '';
    return process.env.WHATSAPP_BOT_NUMBER_ADMIN || '';
}

function isUsableWhatsAppRole(role) {
    const state = sessionStates[role];
    const sock = sessions[role];
    if (!state?.connected || !sock?.user) return false;
    return !!getOwnPhone(sock, getConfiguredRoleNumber(role));
}

function resolveWhatsAppRole(requestedRole) {
    const validRole = Object.values(ROLES).includes(requestedRole) ? requestedRole : ROLES.DISPATCHER;
    if (validRole === ROLES.DISPATCHER) {
        return isUsableWhatsAppRole(ROLES.DISPATCHER) ? ROLES.DISPATCHER : '';
    }
    if (isUsableWhatsAppRole(validRole)) return validRole;
    if (isUsableWhatsAppRole(ROLES.DISPATCHER)) return ROLES.DISPATCHER;
    return '';
}

const sessions = {};
const sessionStates = {};
const resettingRoles = new Set();
const initializingRoles = new Set();
const reconnectTimers = new Map();
const logger = PINO({ level: 'silent' });

let mongoClient = null;
let whatsappAuthCollectionPromise = null;
async function getMongoDb() {
    if (!CONFIG.MONGO_URI) return null;
    if (!mongoClient) {
        mongoClient = new MongoClient(CONFIG.MONGO_URI);
        await mongoClient.connect();
        console.log('✅ Connected to MongoDB Atlas');
    }
    return mongoClient.db();
}

async function getWhatsAppAuthCollection() {
    if (!whatsappAuthCollectionPromise) {
        whatsappAuthCollectionPromise = (async () => {
            const db = await getMongoDb();
            if (!db) return null;
            const collection = db.collection('whatsapp_login_sessions');
            await ensureIndexes(collection);
            return collection;
        })().catch((error) => {
            whatsappAuthCollectionPromise = null;
            throw error;
        });
    }
    return whatsappAuthCollectionPromise;
}


// ==============================================
// SESSION PATH HELPER
// ==============================================

/**
 * מחזיר את נתיב תיקיית ה-auth עבור כל role.
 * על Render → /data/sessions/auth_dispatcher (persistent)
 * מקומית → ./sessions/auth_dispatcher
 */
function getAuthDir(role) {
    return path.join(SESSION_DIR, `auth_${role}`);
}

// ==============================================
// WHATSAPP SESSION INIT
// ==============================================

async function initializeSession(role) {
    if (sessions[role] || initializingRoles.has(role)) return;
    initializingRoles.add(role);
    try {
        await initializeSessionSocket(role);
    } finally {
        initializingRoles.delete(role);
    }
}

async function initializeSessionSocket(role) {
    const authDir = getAuthDir(role);

    // הצג מה קורה עם ה-session
    const sessionExists = CONFIG.MONGO_URI 
        ? '(MongoDB mode — checking collection)'
        : (fs.existsSync(authDir) && fs.readdirSync(authDir).length > 0);  // BUG-11
    console.log(`[${role}] Auth dir: ${authDir} | Existing session: ${sessionExists ? '✅ YES' : '❌ NO (will need QR)'}`);

    // שמירת loggedOut על פני reinitializations — רק connection=open מנקה אותו
    const previousLoggedOut = sessionStates[role]?.loggedOut ?? false;
    sessionStates[role] = {
        connected: false,
        loggedOut: previousLoggedOut,
        qr: null,
        qrDataUrl: null,
        error: null,
        queue: sessionStates[role]?.queue ?? [],
        isProcessing: sessionStates[role]?.isProcessing ?? false
    };

    let state, saveCreds;

    if (CONFIG.MONGO_URI) {
        try {
            const db = await getMongoDb();
            const collection = db.collection(`auth_${role}`);
            const mongoAuth = await useMongoDBAuthState(collection);
            state = mongoAuth.state;
            saveCreds = mongoAuth.saveCreds;
        } catch (err) {
            console.error(`[${role}] ❌ Failed to init MongoDB auth:`, err.message);
            process.exit(1);
        }
    } else {
        const { useMultiFileAuthState } = require('@whiskeysockets/baileys');
        const { state: fileState, saveCreds: fileSaveCreds } = await useMultiFileAuthState(authDir);
        state = fileState;
        saveCreds = fileSaveCreds;
    }

    const { version, isLatest } = await fetchLatestBaileysVersion();

    console.log(`[${role}] Starting Baileys v${version.join('.')} (isLatest: ${isLatest})`);


    const sock = makeWASocket({
        version,
        logger,
        printQRInTerminal: false,
        auth: state,
        browser: ['TaxiPro', 'Chrome', '10.0.0'],
        syncFullHistory: false,
        // חשוב: keepAliveIntervalMs — שולח ping ל-WA למניעת ניתוק
        keepAliveIntervalMs: 25_000
    });

    sessions[role] = sock;
    sock.ev.on('creds.update', () => {
        if (sessions[role] === sock) return saveCreds();
    });

    // ============================================
    // INCOMING MESSAGES → Forward to GAS
    // ============================================
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (sessions[role] !== sock) return;
        if (type !== 'notify') return;

        for (const msg of messages) {
            if (!msg.message || msg.key.fromMe) continue;

            const remoteJid = msg.key.remoteJid;
            const pushName = msg.pushName || 'Unknown';
            const timestamp = msg.messageTimestamp;
            const messageContent = msg.message.ephemeralMessage?.message ||
                msg.message.viewOnceMessage?.message ||
                msg.message.viewOnceMessageV2?.message ||
                msg.message;
            const incomingText = messageContent.conversation ||
                messageContent.extendedTextMessage?.text || '';
            const authToken = parseInboundAuthText(incomingText);

            if (authToken) {
                try {
                    const collection = await getWhatsAppAuthCollection();
                    const senderPhone = getDirectSenderPhone(msg.key);
                    let verified = false;
                    if (collection) {
                        if (role === ROLES.DISPATCHER) {
                            for (const authRole of [ROLES.DRIVER, ROLES.PASSENGER]) {
                                if (await verifyIncomingMessage(
                                    collection,
                                    authToken,
                                    senderPhone,
                                    authRole,
                                    Date.now(),
                                    CONFIG.BRIDGE_API_KEY
                                )) {
                                    verified = true;
                                    break;
                                }
                            }
                        } else if (['driver', 'passenger'].includes(role)) {
                            verified = await verifyIncomingMessage(
                                collection,
                                authToken,
                                senderPhone,
                                role,
                                Date.now(),
                                CONFIG.BRIDGE_API_KEY
                            );
                        }
                    }
                    if (verified) {
                        await sock.sendMessage(remoteJid, { text: 'הקוד אומת. אפשר לחזור לאתר ולהמשיך.' });
                    }
                } catch (error) {
                    console.error(`[${role}] WhatsApp login verification failed:`, error.message);
                }
                continue;
            }

            // 1. Group ID Discovery — auto-reply with JID for config
            const isGroup = remoteJid.endsWith('@g.us');
            if (isGroup) {
                if (incomingText.toLowerCase().includes('group id') ||
                    incomingText.toLowerCase().includes('jid')) {
                    await sock.sendMessage(remoteJid, { text: `✅ Group JID:\n${remoteJid}` });
                    continue;
                }
            }

            // 2. Location Messages → Forward to GAS Webhook
            const loc = msg.message?.locationMessage || msg.message?.liveLocationMessage;
            if (loc?.degreesLatitude && loc?.degreesLongitude) {
                console.log(`[${role}] 📍 Location from ${pushName}: ${loc.degreesLatitude}, ${loc.degreesLongitude}`);

                if (CONFIG.GAS_SCRIPT_URL) {
                    try {
                        await fetch(CONFIG.GAS_SCRIPT_URL, {
                            method: 'POST',
                            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                            body: JSON.stringify({
                                action: 'whatsappWebhook',
                                payload: {
                                    source: 'whatsapp',
                                    role: role,
                                    jid: remoteJid,
                                    pushName: pushName,
                                    lat: loc.degreesLatitude,
                                    lng: loc.degreesLongitude,
                                    isLive: !!msg.message?.liveLocationMessage,
                                    timestamp: timestamp
                                },
                                authToken: CONFIG.BRIDGE_API_KEY
                            })
                        });
                        console.log(`[${role}] ✅ Location forwarded to GAS`);
                    } catch (err) {
                        console.error(`[${role}] ❌ Location forward failed:`, err.message);
                    }
                }
            }
        }
    });

    sock.ev.on('messages.update', (updates) => {
        for (const u of (Array.isArray(updates) ? updates : [updates])) {
            if (u.key?.id) {
                // Status update handler (optional)
            }
        }
    });


    sock.ev.on('connection.update', async (update) => {
        if (sessions[role] !== sock) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            sessionStates[role].qr = qr;
            sessionStates[role].qrDataUrl = null;

            // Generate data-url for dashboard
            try {
                const dataUrl = await qrcode.toDataURL(qr);
                if (sessionStates[role] && sessions[role] === sock) {
                    sessionStates[role].qrDataUrl = dataUrl;
                    sessionStates[role].error = null;
                }
            } catch (err) {
                if (sessionStates[role]) sessionStates[role].error = `QR generation failed: ${err.message}`;
                console.error(`[${role}] QR generation failed:`, err.message);
            }

            const hebrewNames = {
                [ROLES.DISPATCHER]: 'ניהול',
                [ROLES.DRIVER]: 'נהג',
                [ROLES.PASSENGER]: 'נוסע'
            };

            console.log(`\n=========================================`);
            console.log(`📸 סרוק QR עבור: [${hebrewNames[role] || role.toUpperCase()}]`);
            console.log(`🌐 או גש ל: GET /qr?role=${role}&key=YOUR_API_KEY`);
            console.log(`=========================================`);
            qrcodeTerminal.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

            sessions[role] = null;
            sessionStates[role].connected = false;
            sessionStates[role].loggedOut = false;  // BUG-05: נקה fallback flag
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;
            sessionStates[role].error = null;

            console.log(`🔴 [${role}] Connection closed. Status: ${statusCode} | Reconnect: ${shouldReconnect}`);

            if (shouldReconnect) {
                console.log(`🔄 [${role}] Reconnecting in 5s...`);
                scheduleSessionReconnect(role, 5000);
            } else {
                // Logged out — מחיקת session פגום ואתחול מחדש עם QR
                // סימון fallback: הודעות של role זה יועברו ל-Admin עד חיבור מחדש
                sessionStates[role].loggedOut = true;
                console.log(`💣 [${role}] Logged out. Clearing session and restarting for re-scan...`);
                console.log(`⚠️  [${role}] Admin fallback activated — messages will route via [${ROLES.DISPATCHER}] until re-scan.`);

                // BUG-06: העבר הודעות ממתינות ל-dispatcher
                const pending = sessionStates[role].queue.splice(0);
                if (pending.length > 0 && sessionStates[ROLES.DISPATCHER]) {
                    console.log(`⚠️ [${role}] Migrating ${pending.length} queued messages to dispatcher`);
                    sessionStates[ROLES.DISPATCHER].queue.push(...pending);
                    processQueue(ROLES.DISPATCHER);
                }
                let clearResult;
                try {
                    const db = CONFIG.MONGO_URI ? await getMongoDb() : null;
                    clearResult = await clearSessionAuthState(role, SESSION_DIR, db);
                    console.log(`[${role}] Session auth cleared from ${clearResult.storage}`);
                } catch (e) {
                    console.error(`[${role}] Failed to clear session auth: ${e.message}`);
                    // BUG-02: גם אם המחיקה נכשלה — עדיין מנסים לאתחל מחדש
                }
                scheduleSessionReconnect(role, 2000);
            }
        } else if (connection === 'open') {
            const reconnectTimer = reconnectTimers.get(role);
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimers.delete(role);
            sessionStates[role].connected = true;
            const wasLoggedOut = sessionStates[role].loggedOut;  // BUG-07: זכור מצב לפני איפוס
            sessionStates[role].loggedOut = false;
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;
            sessionStates[role].error = null;
            console.log(`🟢 [${role}] WhatsApp Connected! User: ${sock.user?.id || 'unknown'}`);
            if (role !== ROLES.DISPATCHER && wasLoggedOut) {
                // אם היה פעיל Admin fallback — מודיע שחזר לנורמלי
                console.log(`✅ [${role}] Admin fallback deactivated — messages will route via [${role}] again.`);
            }
            processQueue(role);
        }
    });

}

function scheduleSessionReconnect(role, delayMs) {
    if (reconnectTimers.has(role)) return;
    const timer = setTimeout(() => {
        reconnectTimers.delete(role);
        if (sessions[role] || resettingRoles.has(role)) return;
        initializeSession(role).catch(error => {
            if (sessionStates[role]) sessionStates[role].error = `Session restart failed: ${error.message}`;
            console.error(`[${role}] Session restart failed:`, error.message);
            scheduleSessionReconnect(role, 5000);
        });
    }, delayMs);
    reconnectTimers.set(role, timer);
}

// ==============================================
// QUEUE & WORKER
// ==============================================

function validateJID(jid) {
    if (!jid || typeof jid !== 'string') return false;
    const privateJidRegex = /^\d{10,15}(:\d+)?@s\.whatsapp\.net$/;  // BUG-09: multi-device support
    const groupJidRegex = /^\d{10,25}(-\d+)?@g\.us$/;  // BUG-09: טווח גמיש
    return privateJidRegex.test(jid) || groupJidRegex.test(jid);
}

async function processQueue(role) {
    const state = sessionStates[role];
    const sock = sessions[role];
    if (!state || state.isProcessing || !state.connected || state.queue.length === 0) return;

    state.isProcessing = true;

    while (state.queue.length > 0 && state.connected) {
        const chunk = state.queue.splice(0, CONFIG.CONCURRENCY_LIMIT);

        const promises = chunk.map(async (task) => {
            const { jid, text, attempt, resolve } = task;
            try {
                if (text && typeof text === 'object' && text.messageType === 'url_button' && !text.messageId) {
                    text.messageId = generateMessageIDV2(sock.user?.id);
                }
                const sent = await sendQueuedMessage(sock, jid, text);
                console.log(`✅ [${role}] Sent | id: ${sent?.key?.id}`);
                if (resolve) resolve({ ok: true, id: sent?.key?.id });
            } catch (err) {
                const safeError = getSafeSendError(err);
                const errorMessage = safeError.message;
                console.error(`❌ [${role}] Send failed: ${errorMessage}`);
                console.error(`[${role}] Send failure diagnostics: ${JSON.stringify(safeError)}`);
                const isBadRequest = errorMessage.toLowerCase() === 'bad-request' ||
                    err?.output?.statusCode === 400 ||
                    err?.data === 400;
                if (!isBadRequest && attempt < CONFIG.RETRY.ATTEMPTS) {
                    const delay = CONFIG.RETRY.BASE_DELAY * Math.pow(2, attempt);
                    console.log(`⏳ [${role}] Retrying in ${delay}ms (attempt ${attempt + 1})`);
                    setTimeout(() => {
                        state.queue.push({ ...task, attempt: attempt + 1, resolve });
                        if (!state.isProcessing) processQueue(role);
                    }, delay);
                } else {
                    console.error(`☠️ [${role}] Permanent failure after ${attempt} attempts.`);
                    if (resolve) resolve({ ok: false, error: err.message });
                }
            }
        });

        await Promise.allSettled(promises);

        if (state.queue.length > 0) {
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    state.isProcessing = false;
}

function queueMessageAsync(role, jid, text) {
    return new Promise((resolve) => {
        const requestedRole = Object.values(ROLES).includes(role) ? role : ROLES.DISPATCHER;
        // קבוצות תמיד דרך dispatcher
        const desiredRole = jid.endsWith('@g.us') ? ROLES.DISPATCHER : requestedRole;
        let targetRole = resolveWhatsAppRole(desiredRole);
        if (!targetRole) {
            resolve({ ok: false, status: 'failed', error: 'No usable WhatsApp account is connected' });
            return;
        }
        if (targetRole === ROLES.DISPATCHER && desiredRole !== ROLES.DISPATCHER) {
            console.log(`⚠️ [${desiredRole}] unavailable — routing message via [${ROLES.DISPATCHER}] as Admin fallback`);
        }

        const state = targetRole ? sessionStates[targetRole] : null;

        // BUG-03: אזהרה אם גם Admin fallback logged out
        if (sessionStates[ROLES.DISPATCHER]?.loggedOut && targetRole === ROLES.DISPATCHER) {
            console.error(`🚨 CRITICAL: Admin (dispatcher) is also logged out — message to ${jid} will be queued but may never send`);
        }
        if (!state) {
            resolve({ ok: false, status: 'failed', error: `WhatsApp role is not initialized: ${targetRole}` });
            return;
        }

        state.queue.push({ jid, text, attempt: 1, resolve: () => {} });
        resolve({ status: 'queued', assignedRole: targetRole, position: state.queue.length });
        processQueue(targetRole);
    });
}

function queueMessageAndWait(role, jid, text) {
    return new Promise((resolve) => {
        const desiredRole = Object.values(ROLES).includes(role) ? role : ROLES.DISPATCHER;
        const targetRole = resolveWhatsAppRole(desiredRole);
        if (!targetRole) {
            resolve({ ok: false, error: 'No usable WhatsApp account is connected' });
            return;
        }
        if (targetRole === ROLES.DISPATCHER && desiredRole !== ROLES.DISPATCHER) {
            console.log(`⚠️ [${desiredRole}] unavailable — sending auth message via [${ROLES.DISPATCHER}] as Admin fallback`);
        }

        const state = sessionStates[targetRole];

        // BUG-03: אזהרה אם גם Admin fallback logged out
        if (sessionStates[ROLES.DISPATCHER]?.loggedOut && targetRole === ROLES.DISPATCHER) {
            console.error(`🚨 CRITICAL: Admin (dispatcher) is also logged out — auth message to ${jid} will be queued but may never send`);
        }
        if (!state?.connected || !sessions[targetRole]?.user) {
            resolve({ ok: false, error: 'WhatsApp role is offline' });
            return;
        }

        state.queue.push({ jid, text, attempt: 1, resolve });
        processQueue(targetRole);
    });
}

// ==============================================
// EXPRESS SERVER
// ==============================================

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: CONFIG.CORS_ORIGINS }));
app.use(express.json());

// Verbose logging
app.use((req, res, next) => {
    if (req.path !== '/health') { // לא מדפיס health checks
        console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.path}`);
    }
    next();
});

// Auth Middleware
const authMiddleware = (req, res, next) => {
    const raw = req.headers['x-api-key'] || req.headers['authorization'] || req.query.key || '';
    if (!raw) return res.status(401).json({ success: false, error: 'Missing API Key' });
    const clean = raw.startsWith('Bearer ') ? raw.substring(7) : raw;
    if (String(clean).trim() !== String(CONFIG.BRIDGE_API_KEY).trim()) {
        return res.status(403).json({ success: false, error: 'Invalid API Key' });
    }
    next();
};

const limiter = rateLimit({ windowMs: 60_000, max: 120, message: { success: false, error: 'Rate limit exceeded' } });
const whatsappAuthStartLimiter = rateLimit({
    windowMs: 10 * 60_000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many WhatsApp login attempts. Try again later.' }
});
const whatsappAuthStatusLimiter = rateLimit({
    windowMs: 60_000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many status checks. Try again shortly.' }
});
const whatsappAuthConfirmLimiter = rateLimit({
    windowMs: 60_000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many WhatsApp approval attempts. Try again shortly.' }
});
const whatsappAuthVerifyLimiter = rateLimit({
    windowMs: 10 * 60_000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many WhatsApp code attempts. Try again later.' }
});

function getAllowedApprovalOrigin(origin) {
    if (typeof origin !== 'string' || CONFIG.CORS_ORIGINS === '*') return '';
    try {
        const parsed = new URL(origin);
        const isLocalhost = ['localhost', '127.0.0.1'].includes(parsed.hostname);
        if (
            parsed.origin !== origin ||
            parsed.username ||
            parsed.password ||
            (parsed.protocol !== 'https:' && !(isLocalhost && parsed.protocol === 'http:')) ||
            !CONFIG.CORS_ORIGINS.includes(parsed.origin)
        ) return '';
        return parsed.origin;
    } catch {
        return '';
    }
}

// ==============================================
// ROUTES
// ==============================================

// Health (ללא auth — נדרש ל-Render health check + keep-alive ping)
app.get('/health', (req, res) => {
    const statusRpt = {};
    for (const r of Object.values(ROLES)) {
        const st = sessionStates[r];
        statusRpt[r] = st ? { connected: st.connected, queueDepth: st.queue?.length || 0 } : 'not_initialized';
    }
    res.json({ status: 'ok', uptime: Math.round(process.uptime()), sessions: statusRpt });
});

app.post('/whatsapp-auth/start', whatsappAuthStartLimiter, async (req, res) => {
    const { phone, role } = req.body || {};
    if (!['driver', 'passenger'].includes(role)) {
        return res.status(400).json({ success: false, error: 'Invalid login role' });
    }

    // Any unavailable or mismatched role session falls back to Admin (dispatcher).
    const effectiveRole = resolveWhatsAppRole(role);
    if (!effectiveRole) {
        return res.status(503).json({ success: false, error: 'WhatsApp login account is offline' });
    }
    if (effectiveRole !== role) {
        console.log(`⚠️ [${role}] unavailable — using [${ROLES.DISPATCHER}] for WhatsApp authentication`);
    }
    const state = sessionStates[effectiveRole];
    const sock = sessions[effectiveRole];

    if (!state?.connected || !sock?.user) {
        return res.status(503).json({ success: false, error: 'WhatsApp login account is offline' });
    }
    // Keep approval-link sessions working for already deployed clients during
    // rollout. New clients omit callbackOrigin and use the numeric OTP flow.
    const callbackOrigin = role === 'driver' && typeof req.body?.callbackOrigin === 'string'
        ? getAllowedApprovalOrigin(req.body.callbackOrigin)
        : '';
    if (role === 'driver' && req.body?.callbackOrigin && !callbackOrigin) {
        return res.status(403).json({ success: false, error: 'Driver verification origin is not allowed' });
    }
    try {
        const recipientJid = await resolveWhatsAppJid(sock, phone);
        if (!recipientJid) {
            return res.status(422).json({ success: false, error: 'Phone number is not registered on WhatsApp' });
        }

        const collection = await getWhatsAppAuthCollection();
        if (!collection) return res.status(503).json({ success: false, error: 'WhatsApp login storage is unavailable' });

        // Use the exact configured number for the effective, verified WhatsApp socket.
        const ownPhone = getOwnPhone(sock, getConfiguredRoleNumber(effectiveRole));
        if (!ownPhone) {
            console.error(`[${role}] WhatsApp number mismatch for effective role ${effectiveRole}. Verify WHATSAPP_BOT_NUMBER_${effectiveRole === ROLES.DISPATCHER ? 'ADMIN' : effectiveRole.toUpperCase()}`);
        }
        if (callbackOrigin) {
            const session = await createSession(collection, {
                phone,
                role,
                whatsappNumber: ownPhone,
                callbackOrigin
            });
            const delivery = await queueMessageAndWait(
                effectiveRole,
                recipientJid,
                {
                    text: `כדי לאשר את מספר הטלפון שלך ב-TAXIPRO, יש לפתוח את הקישור:\n${session.approvalUrl}\n\nהקישור אישי, חד־פעמי ותוקפו 5 דקות.`,
                    linkPreview: null
                }
            );
            if (!delivery.ok) {
                await deletePendingSession(collection, session.sessionId);
                console.error('[driver] WhatsApp approval message could not be sent:', delivery.error);
                return res.status(503).json({ success: false, error: 'Could not send WhatsApp approval message' });
            }
            return res.json({
                success: true,
                sessionId: session.sessionId,
                expiresAt: session.expiresAt,
                delivery: 'sent'
            });
        }

        const session = await createOtpSession(collection, {
            phone,
            role,
            secret: CONFIG.BRIDGE_API_KEY
        });
        let delivery;
        try {
            delivery = await queueMessageAndWait(
                effectiveRole,
                recipientJid,
                {
                    text: `קוד האימות שלך ל-TAXIPRO הוא ${session.otp}.\nהקוד תקף למשך 5 דקות. אין למסור אותו לאיש.`,
                    linkPreview: null
                }
            );
        } catch {
            await deletePendingSession(collection, session.sessionId);
            console.error(`[${role}] WhatsApp OTP delivery failed`);
            return res.status(503).json({ success: false, error: 'Could not send WhatsApp verification code' });
        }
        if (!delivery.ok) {
            await deletePendingSession(collection, session.sessionId);
            console.error(`[${role}] WhatsApp OTP delivery failed`);
            return res.status(503).json({ success: false, error: 'Could not send WhatsApp verification code' });
        }
        return res.json({
            success: true,
            sessionId: session.sessionId,
            expiresAt: session.expiresAt,
            delivery: 'sent'
        });
    } catch (error) {
        const isInvalid = ['Invalid phone number', 'Invalid login role'].includes(error.message);
        console.error(`[${role}] Could not create WhatsApp login session:`, error.message);
        return res.status(isInvalid ? 400 : 503).json({
            success: false,
            error: isInvalid || error.message === 'WhatsApp account number is unavailable'
                ? error.message
                : 'Could not create WhatsApp login session'
        });
    }
});

app.post('/whatsapp-auth/confirm', whatsappAuthConfirmLimiter, async (req, res) => {
    try {
        const collection = await getWhatsAppAuthCollection();
        if (!collection) return res.status(503).json({ success: false, error: 'WhatsApp login storage is unavailable' });
        const verified = await verifyApprovalLink(collection, req.body?.sessionId, req.body?.token);
        if (!verified) {
            return res.status(400).json({ success: false, error: 'The WhatsApp approval link is invalid or expired' });
        }
        return res.json({ success: true });
    } catch (error) {
        console.error('WhatsApp approval link confirmation failed:', error.message);
        return res.status(503).json({ success: false, error: 'Could not confirm WhatsApp approval link' });
    }
});

app.post('/whatsapp-auth/verify', whatsappAuthVerifyLimiter, async (req, res) => {
    try {
        const collection = await getWhatsAppAuthCollection();
        if (!collection) return res.status(503).json({ success: false, error: 'WhatsApp login storage is unavailable' });
        const verified = await verifyOtpCode(
            collection,
            req.body?.sessionId,
            req.body?.code,
            CONFIG.BRIDGE_API_KEY
        );
        if (!verified) {
            return res.status(400).json({ success: false, error: 'קוד האימות שגוי או שפג תוקפו.' });
        }
        return res.json({ success: true });
    } catch (error) {
        console.error('WhatsApp OTP verification failed:', error.message);
        return res.status(503).json({ success: false, error: 'לא ניתן לאמת את הקוד כרגע.' });
    }
});

app.post('/whatsapp-auth/status', whatsappAuthStatusLimiter, async (req, res) => {
    try {
        const collection = await getWhatsAppAuthCollection();
        if (!collection) return res.status(503).json({ success: false, error: 'WhatsApp login storage is unavailable' });
        const status = await getStatus(collection, req.body?.sessionId);
        return res.json({ success: true, status });
    } catch (error) {
        console.error('WhatsApp login status lookup failed:', error.message);
        return res.status(503).json({ success: false, error: 'Could not check WhatsApp login status' });
    }
});

app.post('/whatsapp-auth/claim', limiter, authMiddleware, async (req, res) => {
    try {
        const collection = await getWhatsAppAuthCollection();
        if (!collection) return res.status(503).json({ success: false, error: 'WhatsApp login storage is unavailable' });
        const sessionId = req.body?.sessionId;
        const verified = await claimVerifiedSession(collection, sessionId, {
            claimId: req.body?.claimId || `legacy:${sessionId || ''}`,
            expectedRole: req.body?.expectedRole,
            expectedPhone: req.body?.expectedPhone
        });
        if (!verified) return res.status(404).json({ success: false, error: 'WhatsApp login session is not verified or has expired' });
        return res.json({ success: true, ...verified });
    } catch (error) {
        console.error('WhatsApp login claim failed:', error.message);
        return res.status(503).json({ success: false, error: 'Could not complete WhatsApp login' });
    }
});

// Readiness is intentionally separate from liveness. Render may keep the
// process alive while WhatsApp is reconnecting; callers that need to send a
// message must verify that all role sessions are actually connected.
app.get('/ready', (req, res) => {
    const sessionsReport = {};
    const dispatcherConnected = isUsableWhatsAppRole(ROLES.DISPATCHER);
    const ready = dispatcherConnected; // BUG-10: Admin fallback covers unavailable role sessions.
    const fallbackActive = [];
    for (const role of Object.values(ROLES)) {
        const connected = isUsableWhatsAppRole(role);
        sessionsReport[role] = connected;
        if (role !== ROLES.DISPATCHER && resolveWhatsAppRole(role) !== role) {
            fallbackActive.push(role);
        }
    }
    res.status(ready ? 200 : 503).json({ ready, uptime: Math.round(process.uptime()), sessions: sessionsReport, fallbackActive });
});

// QR Code endpoint — גש מהדפדפן כדי לסרוק
// GET /qr?role=dispatcher&key=YOUR_API_KEY
app.get('/qr', authMiddleware, (req, res) => {
    const role = req.query.role || ROLES.DISPATCHER;
    const state = sessionStates[role];

    if (!state) {
        return res.status(404).send(`<h2>Role '${role}' not found</h2>`);
    }

    if (state.connected) {
        return res.send(`<html><body style="font-family:sans-serif;text-align:center;padding:40px">
            <h2 style="color:green">✅ [${role}] Connected!</h2>
            <p>No QR needed — this role is already authenticated.</p>
        </body></html>`);
    }

    if (state.qrDataUrl) {
        return res.send(`<html>
            <head><meta http-equiv="refresh" content="30"></head>
            <body style="font-family:sans-serif;text-align:center;padding:40px;background:#f0f0f0">
                <h2>📱 Scan QR — Role: <strong>${role}</strong></h2>
                <p style="color:gray">Page auto-refreshes every 30 seconds</p>
                <img src="${state.qrDataUrl}" style="border:4px solid #333;border-radius:8px;max-width:300px"/>
                <br><br>
                <a href="/qr?role=dispatcher&key=${req.query.key}" style="margin:10px">dispatcher</a> |
                <a href="/qr?role=driver&key=${req.query.key}" style="margin:10px">driver</a> |
                <a href="/qr?role=passenger&key=${req.query.key}" style="margin:10px">passenger</a>
            </body></html>`);
    }

    // אין QR עדיין — ממתין
    return res.send(`<html>
        <head><meta http-equiv="refresh" content="5"></head>
        <body style="font-family:sans-serif;text-align:center;padding:40px">
            <h2>⏳ [${role}] Generating QR...</h2>
            <p>Page will refresh automatically.</p>
        </body></html>`);
});

    // Status
app.get('/status', authMiddleware, (req, res) => {
    const sessionsReport = {};
    let anyQrDataUrl = null;
    let allConnected = true;
    let qrRole = null;

    const hebrewNames = {
        [ROLES.DISPATCHER]: 'מנהל (ניהול)',
        [ROLES.DRIVER]: 'נהג',
        [ROLES.PASSENGER]: 'נוסע'
    };

    for (const r of Object.values(ROLES)) {
        const st = sessionStates[r];
        const connected = isUsableWhatsAppRole(r);
        allConnected = allConnected && connected;
        const effectiveRole = resolveWhatsAppRole(r);
        sessionsReport[r] = st ? {
            connected,
            loggedOut: !!st.loggedOut,
            usingAdminFallback: r !== ROLES.DISPATCHER && effectiveRole === ROLES.DISPATCHER,
            queueDepth: st.queue?.length || 0,
            waitingForQr: !!st.qr,
            error: st.error || null,
            qr: st.qrDataUrl || null,
            qrDataUrl: st.qrDataUrl || null,
            hebrewName: hebrewNames[r] || r,
        } : 'not_initialized';
        if (st?.qrDataUrl && !anyQrDataUrl) {
            anyQrDataUrl = st.qrDataUrl;
            qrRole = r;
        }
    }

    res.json({
        ok: true,
        data: {
            connected: allConnected,
            qr: anyQrDataUrl || null,
            qrRole: qrRole ? hebrewNames[qrRole] || qrRole : null,
            qrRoleRaw: qrRole || null,
            lastUpdate: new Date().toISOString(),
            sessionDir: SESSION_DIR,
            mongoConnected: !!mongoClient,
            userData: { 
                name: 'multi-bot', 
                roles: sessionsReport,
                qrRole: qrRole ? hebrewNames[qrRole] || qrRole : null,
                hebrewNames 
            },
            // Keep this explicit so monitoring clients can distinguish a
            // connected process from a bridge that is missing one WhatsApp account.
            ready: allConnected
        }
    });
});

// Reset session — מחיקת session ספציפי לסריקה מחדש
// POST /reset-session { "role": "driver" }
app.post('/reset-session', authMiddleware, async (req, res) => {
    const { role } = req.body || {};
    if (!role || !Object.values(ROLES).includes(role)) {
        return res.status(400).json({ success: false, error: `Invalid role. Use: ${Object.values(ROLES).join(', ')}` });
    }
    if (resettingRoles.has(role) || initializingRoles.has(role)) {
        return res.status(409).json({ success: false, error: `Session reset already in progress for [${role}]` });
    }

    resettingRoles.add(role);
    try {
        const reconnectTimer = reconnectTimers.get(role);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimers.delete(role);
        const oldSocket = sessions[role];
        sessions[role] = null;
        if (oldSocket) oldSocket.end(new Error('Session reset requested'));
        if (sessionStates[role]) {
            sessionStates[role].connected = false;
            sessionStates[role].loggedOut = false;  // BUG-05: נקה fallback flag
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;
        }
        const db = CONFIG.MONGO_URI ? await getMongoDb() : null;
        const result = await clearSessionAuthState(role, SESSION_DIR, db);
        console.log(`[${role}] Session auth cleared from ${result.storage}`);
        setTimeout(() => {
            initializeSession(role)
                .catch(err => {
                    if (sessionStates[role]) sessionStates[role].error = `Session restart failed: ${err.message}`;
                    console.error(`[${role}] Session restart failed:`, err.message);
                })
                .finally(() => resettingRoles.delete(role));
        }, 500);
        res.json({ success: true, message: `Session for [${role}] cleared. Reconnecting...`, storage: result.storage });
    } catch (e) {
        resettingRoles.delete(role);
        console.error(`[${role}] Session reset failed:`, e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// Broadcast / Send Message
async function handleBroadcast(req, res) {
    const { text, targetGroupJid, jid, role, messageType, buttonText, url, footer } = req.body || {};
    let { jids } = req.body || {};

    if (!jids) jids = [];
    if (jid && !jids.includes(jid)) jids.push(jid);
    if (targetGroupJid && !jids.includes(targetGroupJid)) jids.push(targetGroupJid);

    if (jids.length === 0) {
        return res.status(400).json({ success: false, error: 'Missing jid(s) or targetGroupJid' });
    }
    const preparedMessage = prepareQueuedMessage(
        { messageType, text, buttonText, url, footer },
        CONFIG.ENABLE_RATING_URL_BUTTON,
        CONFIG.MAX_TEXT_LENGTH
    );
    if (!preparedMessage.valid) {
        return res.status(400).json({ success: false, error: preparedMessage.error });
    }
    const queuedMessage = preparedMessage.message;

    const results = [];
    for (const targetJid of jids) {
        if (!validateJID(targetJid)) {
            results.push({ jid: targetJid, status: 'rejected', error: 'Invalid JID format' });
            continue;
        }
        const targetRole = Object.values(ROLES).includes(role) ? role : ROLES.DISPATCHER;
        const queueRes = await queueMessageAsync(targetRole, targetJid, queuedMessage);
        results.push({ jid: targetJid, ...queueRes });
    }

    return res.json({ success: true, processed: results.length, details: results });
}

app.post('/new-order', limiter, authMiddleware, handleBroadcast);
app.post('/send-message', limiter, authMiddleware, handleBroadcast);

// Edit Message
app.post('/edit-message', limiter, authMiddleware, async (req, res) => {
    const { messageId, text, jid, role } = req.body || {};
    if (!messageId || !text || !jid) {
        return res.status(400).json({ success: false, error: 'Missing messageId, text, or jid' });
    }
    if (!validateJID(jid)) {
        return res.status(400).json({ success: false, error: 'Invalid JID format' });
    }

    const targetRole = Object.values(ROLES).includes(role) ? role : ROLES.DISPATCHER;
    const queueRes = await queueMessageAsync(targetRole, jid, { text, edit: { id: messageId, remoteJid: jid, fromMe: true } });
    res.json({ success: true, ...queueRes });
});

// ==============================================
// GRACEFUL SHUTDOWN
// ==============================================

process.on('uncaughtException', (err) => console.error('💥 UNCAUGHT EXCEPTION:', err));
process.on('unhandledRejection', (reason) => console.error('💥 UNHANDLED REJECTION:', reason));
process.on('SIGTERM', async () => {
    console.log('📴 SIGTERM received. Graceful shutdown...');
    for (const role of Object.values(ROLES)) {
        if (sessions[role]) {
            try { sessions[role].end(); } catch (e) { /* ignore */ }
        }
    }
    process.exit(0);
});

// ==============================================
// STARTUP
// ==============================================

async function runSystem() {
    console.log('\n==========================================');
    console.log('  WhatsApp Multi-Bot Bridge (Render Ready)');
    console.log(`  Session storage: ${SESSION_DIR}`);
    console.log('==========================================\n');

    await initializeSession(ROLES.DISPATCHER);
    await new Promise(resolve => setTimeout(resolve, 2000));
    await initializeSession(ROLES.DRIVER);
    await new Promise(resolve => setTimeout(resolve, 2000));
    await initializeSession(ROLES.PASSENGER);

    // BUG-12: Express נפתח רק אחרי שכל הסשנים אותחלו
        app.listen(CONFIG.PORT, () => {
        console.log(`\n🚀 Bridge listening on port ${CONFIG.PORT}`);
        console.log(`📱 Scan QR codes at: /qr?role=dispatcher&key=YOUR_KEY\n`);
    });

    // ============================================
    // SELF-KEEP-ALIVE (Render Free Tier)
    // ============================================
    if (CONFIG.RENDER_URL) {
        console.log(`💓 Self-ping enabled for: ${CONFIG.RENDER_URL}`);
        setInterval(async () => {
            try {
                const url = `${CONFIG.RENDER_URL.replace(/\/$/, '')}/health`;
                await fetch(url);
                // console.log('💓 Pinged self /health');
            } catch (e) {
                console.warn('💓 Self-ping failed:', e.message);
            }
        }, 9 * 60 * 1000); // Every 9 minutes
    }
}


runSystem();

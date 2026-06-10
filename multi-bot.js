require('dotenv').config();
const {
    makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion,
    BufferJSON
} = require('@whiskeysockets/baileys');
const { MongoClient } = require('mongodb');
const { useMongoDBAuthState } = require('./mongo-auth-state');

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

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || '';
if (!MONGO_URI) {
    console.warn('MONGO_URI not provided. Using local filesystem for sessions.');
}


// SESSION_DIR: על Render זה /data/sessions (persistent disk)
// מקומית: ./sessions
const SESSION_DIR = process.env.SESSION_DIR
    ? path.resolve(process.env.SESSION_DIR)
    : path.join(__dirname, 'sessions');

// ודא שהתיקייה קיימת
if (!fs.existsSync(SESSION_DIR)) {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    console.log(`Created session directory: ${SESSION_DIR}`);
}

console.log(`Sessions will be stored in: ${SESSION_DIR}`);

const CONFIG = {
    PORT: process.env.PORT || 3000,
    BRIDGE_API_KEY: BRIDGE_API_KEY,
    MONGO_URI: MONGO_URI,
    GAS_SCRIPT_URL: process.env.GAS_SCRIPT_URL || '',
    RENDER_URL: process.env.RENDER_URL || '',
    TARGET_GROUP_JID: process.env.TARGET_GROUP_JID || '',
    CORS_ORIGINS: process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(',').map(s => s.trim())
        : [
            'https://admenachem-il.netlify.app',
            'https://taxipro-il.netlify.app',
            'http://localhost:5173',
            'http://localhost:3000'
        ],
    MAX_TEXT_LENGTH: 4096,
    RETRY: { ATTEMPTS: 3, BASE_DELAY: 1500 },
    CONCURRENCY_LIMIT: 3,

    WHATSAPP_BOT_NUMBER_ADMIN: process.env.WHATSAPP_BOT_NUMBER_ADMIN || '',
    WHATSAPP_BOT_NUMBER_DRIVER: process.env.WHATSAPP_BOT_NUMBER_DRIVER || '',
    WHATSAPP_BOT_NUMBER_PASSENGER: process.env.WHATSAPP_BOT_NUMBER_PASSENGER || '',
};

// ==============================================
// TELEGRAM ALERT UTILITY — with dedup + acknowledge button
// ==============================================

// In-memory store: maps alert fingerprint → { sentAt, acknowledged }
const alertStore = new Map();
const ALERT_DEDUP_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

function fingerprintAlert(message) {
    return message.replace(/\*/g, '').replace(/`/g, '').substring(0, 80).trim();
}

async function sendTelegramAlert(message) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) return;

    const fp = fingerprintAlert(message);
    const now = Date.now();
    const entry = alertStore.get(fp);

    // Dedup: if sent recently AND not acknowledged, skip
    if (entry && !entry.acknowledged && (now - entry.sentAt < ALERT_DEDUP_WINDOW_MS)) {
        return;
    }

    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: `🚨 *Taxi Bridge Error Report*\n\n${message}`,
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: '✅ אישור קריאה', callback_data: `ack|${fp.substring(0, 40)}` }]
                    ]
                }
            })
        });

        // Mark as sent (not yet acknowledged)
        alertStore.set(fp, { sentAt: now, acknowledged: false });
        // Auto-expire after dedup window so future similar alerts can send
        setTimeout(() => {
            const e = alertStore.get(fp);
            if (e && !e.acknowledged) alertStore.delete(fp);
        }, ALERT_DEDUP_WINDOW_MS);
    } catch (e) {
        console.error('Failed to send Telegram alert:', e.message);
    }
}

// Poll for acknowledge button presses from Telegram
let lastUpdateOffset = 0;
async function pollTelegramCallbacks() {
    if (!process.env.TELEGRAM_BOT_TOKEN) return;
    const token = process.env.TELEGRAM_BOT_TOKEN;
    try {
        const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=${lastUpdateOffset}&timeout=1`);
        const json = await res.json();
        if (!json.ok || !json.result) return;
        for (const update of json.result) {
            if (update.callback_query?.data?.startsWith('ack|')) {
                const fp = update.callback_query.data.replace('ack|', '');
                const entry = alertStore.get(fp);
                if (entry && !entry.acknowledged) {
                    entry.acknowledged = true;
                    console.log(`[TELEGRAM] Alert acknowledged: ${fp.substring(0, 40)}...`);
                }
                // Remove the button from the message
                const { chat, message_id } = update.callback_query.message;
                await fetch(`https://api.telegram.org/bot${token}/editMessageReplyMarkup`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chat.id, message_id, reply_markup: { inline_keyboard: [] } })
                }).catch(() => { });
            }
            if (update.update_id >= lastUpdateOffset) lastUpdateOffset = update.update_id + 1;
        }
    } catch (e) { /* silent */ }
}

// Poll for acknowledge callbacks every 3 seconds
setInterval(pollTelegramCallbacks, 3000);

// Global Error Catchers for server crashes
process.on('uncaughtException', (err) => {
    const errMsg = err && err.message ? err.message : String(err);
    console.error('Fatal Error:', err);
    sendTelegramAlert(`🔥 *CRASH DETECTED*\n\nUncaught Exception:\n\`${errMsg}\``);
});

process.on('unhandledRejection', (reason, promise) => {
    const reasonMsg = reason && reason.message ? reason.message : String(reason);
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    sendTelegramAlert(`⚠️ *Unhandled Rejection*\n\nReason:\n\`${reasonMsg}\``);
});

// Utility to mask phone numbers in logs
function maskJid(jid) {
    if (!jid || typeof jid !== 'string') return jid;
    return jid.replace(/^(\d{5})\d+(\d{2}@)/, '$1***$2');
}


const ROLES = {
    DISPATCHER: 'dispatcher',
    DRIVER: 'driver',
    PASSENGER: 'passenger'
};

const sessions = {};
const sessionStates = {};
// הגדלת מכסת המאזינים למניעת אזהרות ב-Render (20 covers all roles and events comfortably)
process.setMaxListeners(20);

// [FIX E-03] Unified Pino logger with configurable log level for structured logging
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const logger = PINO({
    level: LOG_LEVEL,
    transport: process.env.NODE_ENV !== 'production' ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: true }
    } : undefined
});

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(id);
        return res;
    } catch (error) {
        clearTimeout(id);
        if (error.name === 'AbortError') {
            throw new Error(`Request timed out after ${timeoutMs}ms`);
        }
        throw error;
    }
}

let mongoClient = null;
async function getMongoDb() {
    if (!CONFIG.MONGO_URI) return null;
    if (!mongoClient) {
        mongoClient = new MongoClient(CONFIG.MONGO_URI);
        await mongoClient.connect();
        console.log('✅ Connected to MongoDB Atlas');
    }
    return mongoClient.db();
}


// ==============================================
// AUDIT LOG UTILITY
// ==============================================
let lastRotationCheckTime = 0;

async function logAudit(role, event, data) {
    try {
        const timestamp = new Date().toISOString();
        const entry = JSON.stringify({ ts: timestamp, role, event, ...data });
        const logPath = path.join(SESSION_DIR, 'audit.log');

        const now = Date.now();
        if (now - lastRotationCheckTime > 60000) {
            lastRotationCheckTime = now;
            try {
                const stats = await fs.promises.stat(logPath);
                const today = new Date().toISOString().slice(0, 10);
                const modDate = stats.mtime.toISOString().slice(0, 10);
                if (stats.size > 1 * 1024 * 1024 || modDate !== today) {
                    const archive = path.join(SESSION_DIR, 'audit.' + modDate + '.log');
                    await fs.promises.rename(logPath, archive).catch(() => { });
                    const files = await fs.promises.readdir(SESSION_DIR);
                    const candidates = files.filter(f => f.startsWith('audit.') && f.endsWith('.log') && f !== 'audit.log');
                    if (candidates.length > 7) {
                        candidates.sort();
                        const toDelete = candidates.slice(0, candidates.length - 7);
                        for (const old of toDelete) {
                            await fs.promises.unlink(path.join(SESSION_DIR, old)).catch(() => { });
                        }
                    }
                }
            } catch (err) {
                if (err.code !== 'ENOENT') console.error('[logAudit] rotation check failed:', err.message);
            }
        }
        await fs.promises.appendFile(logPath, entry + '\n').catch(() => { });
    } catch { /* silent */ }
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
    const authDir = getAuthDir(role);

    // הצג מה קורה עם ה-session
    const sessionExists = fs.existsSync(authDir) && fs.readdirSync(authDir).length > 0;
    console.log(`[${role}] Auth dir: ${authDir} | Existing session: ${sessionExists ? '✅ YES' : '❌ NO (will need QR)'}`);

    sessionStates[role] = {
        connected: false,
        qr: null,
        qrDataUrl: null,
        queue: [],
        isProcessing: false,
        circuitBreaker: {
            state: 'CLOSED', // CLOSED | OPEN | HALF_OPEN
            consecutiveFailures: 0,
            lastFailureTime: 0,
            nextRetryDelay: 5000,
            maxRetryDelay: 120000, // cap at 2 minutes
            failureThreshold: 5,   // open circuit after 5 consecutive failures
            halfOpenAfter: 60000   // try recovery after 60s in OPEN state
        }
    };

    // Log group filter config for this role
    if (CONFIG.TARGET_GROUP_JID) {
        console.log(`[${role}] 🔒 Group filter: ONLY processing messages from ${CONFIG.TARGET_GROUP_JID}`);
    } else {
        console.log(`[${role}] ⚠️ No TARGET_GROUP_JID configured — processing ALL groups`);
    }

    let state, saveCreds;
    let authSource = 'unknown';
    let loadError = null;

    if (CONFIG.MONGO_URI) {
        try {
            const db = await getMongoDb();
            const collection = db.collection(`auth_${role}`);
            const mongoAuth = await useMongoDBAuthState(collection);
            state = mongoAuth.state;
            saveCreds = mongoAuth.saveCreds;
            authSource = 'MongoDB';

            // Detailed diagnostics
            const totalDocs = await collection.countDocuments({});
            const credsCount = await collection.countDocuments({ _id: 'creds' });
            const sessionKeys = await collection.countDocuments({ _id: { $regex: '^keys/sessions/' } });
            const senderKeys = await collection.countDocuments({ _id: { $regex: '^keys/senderKeys/' } });

            console.log(`[${role}] 📊 MongoDB auth_${role}: ${totalDocs} docs | creds: ${credsCount} | sessionKeys: ${sessionKeys} | senderKeys: ${senderKeys}`);

            // Check stored phone vs expected
            const expected = CONFIG[`WHATSAPP_BOT_NUMBER_${role.toUpperCase()}`] || '';
            if (state.creds?.me?.id) {
                const storedPhone = state.creds.me.id;
                console.log(`[${role}] 📱 Stored phone: ${storedPhone} | Expected: ${expected || 'not configured'}`);
                if (expected && storedPhone && !storedPhone.startsWith(expected.replace(/^\+/, ''))) {
                    console.error(`[${role}] 🚨 WRONG PHONE SESSION! Expected ${expected}, got ${storedPhone}`);
                    console.error(`[${role}] 💡 Fix: run 'node diagnose.js --clear ${role}' then re-scan QR`);
                }
            } else if (state.creds?.registered) {
                console.log(`[${role}] ⚠️ Session exists but no phone number in creds — may need re-auth`);
            }
        } catch (err) {
            loadError = err;
            console.error(`[${role}] ❌ Failed to init MongoDB auth:`, err.message);
            console.error(`[${role}]    Stack: ${err.stack?.split('\n').slice(0, 3).join('\n    ')}`);
        }
    } else {
        try {
            const { useMultiFileAuthState } = require('@whiskeysockets/baileys');
            const { state: fileState, saveCreds: fileSaveCreds } = await useMultiFileAuthState(authDir);
            state = fileState;
            saveCreds = fileSaveCreds;
            authSource = 'Local Filesystem';

            const files = fs.existsSync(authDir) ? fs.readdirSync(authDir) : [];
            console.log(`[${role}] 📂 Local auth dir: ${files.length} files — [${files.join(', ')}]`);
            if (state.creds?.me?.id) {
                console.log(`[${role}] 📱 Stored phone: ${state.creds.me.id}`);
            }
        } catch (err) {
            loadError = err;
            console.error(`[${role}] ❌ Failed to init filesystem auth:`, err.message);
            console.error(`[${role}]    Stack: ${err.stack?.split('\n').slice(0, 3).join('\n    ')}`);
        }
    }

    const { version, isLatest } = await fetchLatestBaileysVersion();

    console.log(`[${role}] Starting Baileys v${version.join('.')} (isLatest: ${isLatest})`);


    // Filtered logger for Baileys — suppresses known harmless decrypt errors
    // for messages sent before the current session (missing Signal keys).
    const baileysLogger = logger.child({});
    const _origError = baileysLogger.error.bind(baileysLogger);
    const SUPPRESSED_ERROR_PATTERNS = [
        "Cannot destructure '(intermediate value)' as it is undefined",
        "Missing Signal key for",
        "Failed to decrypt",
        "No decryption key found for",
        "Key pair not found",
        "Invalid message key",
        "Signal key not found",
    ];
    baileysLogger.error = (obj, ...args) => {
        const msg = (typeof obj === 'object' && obj?.err?.message) ? obj.err.message : String(obj);
        if (SUPPRESSED_ERROR_PATTERNS.some(p => msg.includes(p))) return;
        _origError(obj, ...args);
    };

    const sock = makeWASocket({
        version,
        logger: baileysLogger,
        printQRInTerminal: false,
        auth: state,
        browser: ['TaxiPro', 'Chrome', '10.0.0'],
        syncFullHistory: false,
        // הגדלת timeouts — Render Free Tier איטי במיוחד ב-init queries (fetchProps)
        connectTimeoutMs: 60_000,
        defaultQueryTimeoutMs: 120_000, // הוגדל מ-60s ל-120s למניעת Timed Out
        keepAliveIntervalMs: 25_000,
        retryRequestDelayMs: 2000,      // המתנה בין ניסיונות חוזרים
        generateHighQualityLinkPreview: false // חוסך משאבים
    });

    sock.ev.on('creds.update', saveCreds);

    // ============================================
    // INCOMING MESSAGES → Forward to GAS
    // ============================================
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            try {
                if (!msg.message || msg.key.fromMe) continue;

                const remoteJid = msg.key.remoteJid;
                const pushName = msg.pushName || 'Unknown';
                const timestamp = msg.messageTimestamp;
                const isGroup = remoteJid.endsWith('@g.us');

                // FILTER: Only forward messages from the configured target group
                // Private messages (not groups) are always allowed through
                if (isGroup && CONFIG.TARGET_GROUP_JID && remoteJid !== CONFIG.TARGET_GROUP_JID) {
                    console.log(`[${role}] ⏭️ Ignoring message from non-target group: ${remoteJid}`);
                    continue;
                }

                // 1. Group ID Discovery — auto-reply with JID for config
                if (isGroup) {
                    const bodyText = msg.message?.conversation ||
                        msg.message?.extendedTextMessage?.text || '';
                    if (bodyText.toLowerCase().includes('group id') ||
                        bodyText.toLowerCase().includes('jid')) {
                        await sock.sendMessage(remoteJid, { text: `✅ Group JID:\n${remoteJid}` });
                        await logAudit(role, 'group_jid_reply', { to: maskJid(remoteJid) });
                        continue;
                    }
                }

                await logAudit(role, 'message_received', { from: maskJid(remoteJid), pushName, isGroup });

                // 2. Location Messages → Forward to GAS Webhook
                const loc = msg.message?.locationMessage || msg.message?.liveLocationMessage;
                if (loc?.degreesLatitude && loc?.degreesLongitude) {
                    console.log(`[${role}] 📍 Location from ${pushName}: ${loc.degreesLatitude}, ${loc.degreesLongitude}`);

                    if (CONFIG.GAS_SCRIPT_URL) {
                        try {
                            await fetchWithTimeout(CONFIG.GAS_SCRIPT_URL, {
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

                // 3. Text/Catalog Messages → Forward to GAS
                const bodyText = msg.message?.conversation ||
                    msg.message?.extendedTextMessage?.text || '';
                if (bodyText && !loc) {
                    console.log(`[${role}] 💬 Message from ${pushName}: ${bodyText.substring(0, 100)}`);

                    if (CONFIG.GAS_SCRIPT_URL) {
                        try {
                            await fetchWithTimeout(CONFIG.GAS_SCRIPT_URL, {
                                method: 'POST',
                                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                                body: JSON.stringify({
                                    action: 'whatsappWebhook',
                                    payload: {
                                        source: 'whatsapp',
                                        role: role,
                                        jid: remoteJid,
                                        pushName: pushName,
                                        message: bodyText,
                                        timestamp: timestamp
                                    },
                                    authToken: CONFIG.BRIDGE_API_KEY
                                })
                            });
                        } catch (err) {
                            console.error(`[${role}] ❌ Message forward failed:`, err.message);
                        }
                    }
                }
            } catch (err) {
                console.error(`[${role}] ❌ Message processing error:`, err.message);
            }
        }
    });

    sock.ev.on('messages.update', async (updates) => {
        for (const u of (Array.isArray(updates) ? updates : [updates])) {
            const status = u.update?.status;
            if (!u.key?.id || !status) continue;

            const statusText = status === 2 ? 'נשלח' : status === 3 ? 'נקרא' : status === 4 ? 'הוקלט' : String(status);
            console.log(`[${role}] 📨 Message ${u.key.id.substring(0, 12)}... status: ${statusText}`);

            if (CONFIG.GAS_SCRIPT_URL) {
                try {
                    await fetchWithTimeout(CONFIG.GAS_SCRIPT_URL, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({
                            action: 'messageAck',
                            payload: {
                                messageId: u.key.id,
                                status,
                                statusText,
                                remoteJid: u.key.remoteJid,
                                fromMe: u.key.fromMe,
                                role
                            },
                            authToken: CONFIG.BRIDGE_API_KEY
                        })
                    });
                } catch (err) {
                    console.warn(`[${role}] ACK forward failed:`, err.message);
                }
            }
        }
    });


    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            sessionStates[role].qr = qr;
            sessionStates[role].qrDataUrl = null;

            // Generate data-url for dashboard
            try {
                const dataUrl = await qrcode.toDataURL(qr);
                if (sessionStates[role]) sessionStates[role].qrDataUrl = dataUrl;
            } catch { /* ignore */ }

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
            const cb = sessionStates[role].circuitBreaker;

            cb.consecutiveFailures++;
            cb.lastFailureTime = Date.now();

            if (cb.consecutiveFailures >= cb.failureThreshold) {
                cb.state = 'OPEN';
                cb.nextRetryDelay = Math.min(
                    cb.nextRetryDelay * 2,
                    cb.maxRetryDelay
                );
                console.warn(`⚠️ [${role}] Circuit breaker OPEN after ${cb.consecutiveFailures} failures. Next retry in ${cb.nextRetryDelay}ms`);
                sendTelegramAlert(`⚠️ *Circuit Breaker:* ${role}\n⛔ ${cb.failureThreshold} failed connections\n🕐 Next attempt: ${Math.round(cb.nextRetryDelay / 1000)}s`);
            }

            sessionStates[role].connected = false;
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;

            console.log(`🔴 [${role}] Connection closed. Status: ${statusCode} | Reconnect: ${shouldReconnect} | CB: ${cb.state}`);

            const hebrewNames = { [ROLES.DISPATCHER]: 'ניהול', [ROLES.DRIVER]: 'נהג', [ROLES.PASSENGER]: 'נוסע' };
            const roleName = hebrewNames[role] ? hebrewNames[role] : role;
            sendTelegramAlert(`🔌 *Bridge Disconnected*\n*Role:* ${roleName}\n*Status Code:* ${statusCode}\n*CB State:* ${cb.state}`);

            if (shouldReconnect) {
                const delayMs = cb.state === 'OPEN' ? cb.nextRetryDelay : 5000;
                if (cb.consecutiveFailures >= cb.failureThreshold * 2) {
                    sendTelegramAlert(
                        `🔴 *Persistent Session Failure: ${role}*\n\n` +
                        `Failed ${cb.consecutiveFailures}x (threshold: ${cb.failureThreshold}). ` +
                        `Next attempt in ${Math.round(delayMs / 1000)}s. ` +
                        `Check WhatsApp session/phone number on Render.`
                    );
                }
                if (cb.state === 'OPEN') {
                    console.log(`⏳ [${role}] Circuit breaker blocking reconnect, will try in ${cb.nextRetryDelay}ms`);
                    setTimeout(() => initializeSession(role), cb.nextRetryDelay);
                } else {
                    console.log(`🔄 [${role}] Reconnecting in 5s...`);
                    setTimeout(() => initializeSession(role), 5000);
                }
            } else {
                // Logged out — reset circuit breaker + clear session
                cb.state = 'CLOSED';
                cb.consecutiveFailures = 0;
                cb.nextRetryDelay = 5000;

                console.log(`💣 [${role}] Logged out or fatal error. Clearing ALL session data (Local + Mongo)...`);
                const authPath = getAuthDir(role);
                try {
                    if (fs.existsSync(authPath)) {
                        fs.rmSync(authPath, { recursive: true, force: true });
                        console.log(`🧹 [${role}] Local session files cleared`);
                    }
                } catch (e) {
                    console.error(`[${role}] Failed to clear local session:`, e.message);
                }

                if (CONFIG.MONGO_URI) {
                    try {
                        const db = await getMongoDb();
                        await db.collection(`auth_${role}`).deleteMany({});
                        console.log(`🧹 [${role}] MongoDB session collection cleared`);
                    } catch (err) {
                        console.error(`[${role}] Failed to clear MongoDB session:`, err.message);
                    }
                }

                console.log(`🔄 [${role}] Restarting for fresh QR scan in 3s...`);
                setTimeout(() => initializeSession(role), 3000);
            }
        } else if (connection === 'open') {
            const cb = sessionStates[role].circuitBreaker;
            cb.state = 'CLOSED';
            cb.consecutiveFailures = 0;
            cb.nextRetryDelay = 5000;

            sessionStates[role].connected = true;
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;
            console.log(`🟢 [${role}] WhatsApp Connected! User: ${sock.user?.id || 'unknown'} | CB: ${cb.state}`);

            // Session validation
            const expectedNumbers = {
                [ROLES.DISPATCHER]: CONFIG.WHATSAPP_BOT_NUMBER_ADMIN,
                [ROLES.DRIVER]: CONFIG.WHATSAPP_BOT_NUMBER_DRIVER,
                [ROLES.PASSENGER]: CONFIG.WHATSAPP_BOT_NUMBER_PASSENGER,
            };
            const expected = expectedNumbers[role];
            const actual = sock.user?.id;
            const actualNumber = actual ? actual.split(':')[0] : null;

            if (expected && actualNumber && !actualNumber.startsWith(expected.replace(/^\+/, ''))) {
                console.error(`[${role}] 🚨 WRONG PHONE! Expected ${expected}, got ${actualNumber}. Clearing session...`);
                sendTelegramAlert(`🚨 *Wrong Phone Session*\n*Role:* ${role}\n*Expected:* ${expected}\n*Got:* ${actualNumber}\nClearing session.`);
                sessionStates[role].connected = false;

                // Clear local + mongo
                const authPath = getAuthDir(role);
                try {
                    if (fs.existsSync(authPath)) fs.rmSync(authPath, { recursive: true, force: true });
                    if (CONFIG.MONGO_URI) {
                        const db = await getMongoDb();
                        await db.collection(`auth_${role}`).deleteMany({});
                    }
                } catch (e) { console.error(`[${role}] Clear failed:`, e.message); }

                sessions[role]?.end();
                setTimeout(() => initializeSession(role), 3000);
                return;
            }

            if (actualNumber) {
                console.log(`[${role}] ✅ Phone validated: ${actualNumber}`);
            }

            processQueue(role);
        }
    });

    sessions[role] = sock;
}

// ==============================================
// QUEUE & WORKER
// ==============================================

function validateJID(jid) {
    if (!jid || typeof jid !== 'string') return false;
    const privateJidRegex = /^\d{8,18}@s\.whatsapp\.net$/;
    const groupJidRegex = /^\d{8,25}(-\d+)?@g\.us$/;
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
                const msgPayload = typeof text === 'object' ? text : { text };
                const sent = await sock.sendMessage(jid, msgPayload);
                console.log(`✅ [${role}] Sent to ${maskJid(jid)} | id: ${sent?.key?.id}`);
                await logAudit(role, 'message_sent', { to: maskJid(jid), msgId: sent?.key?.id });
                if (resolve) resolve({ ok: true, id: sent?.key?.id });
            } catch (err) {
                console.error(`❌ [${role}] Send failed for ${jid}: ${err.message}`);
                await logAudit(role, 'message_send_failed', { to: maskJid(jid), error: err.message, attempt });
                if (attempt < CONFIG.RETRY.ATTEMPTS) {
                    const delay = CONFIG.RETRY.BASE_DELAY * Math.pow(2, attempt);
                    console.log(`⏳ [${role}] Retrying ${maskJid(jid)} in ${delay}ms (attempt ${attempt + 1})`);
                    setTimeout(() => {
                        state.queue.push({ jid, text, attempt: attempt + 1, resolve });
                        processQueue(role);
                    }, delay);
                } else {
                    console.error(`☠️ [${role}] Permanent failure for ${jid} after ${attempt} attempts.`);
                    sendTelegramAlert(`✉️❌ *Message Delivery Failed*\n*Role:* ${role}\n*Target:* \`${maskJid(jid)}\`\n*Error:* \`${err.message}\``);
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
        const targetRole = sessions[role] ? role : ROLES.DISPATCHER;
        const state = sessionStates[targetRole];

        if (!state || !state.connected) {
            return resolve({ ok: false, error: 'Session is disconnected or not initialized', status: 'failed' });
        }

        // Push to queue with the actual resolve function so we wait for the result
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

// ==============================================
// ROUTES
// ==============================================

// Health (ללא auth — נדרש ל-Render health check + keep-alive ping)
app.get('/health', (req, res) => {
    const statusRpt = {};
    for (const r of Object.values(ROLES)) {
        const st = sessionStates[r];
        if (!st) {
            statusRpt[r] = 'not_initialized';
            continue;
        }
        const cb = st.circuitBreaker;
        statusRpt[r] = {
            connected: st.connected,
            queueDepth: st.queue?.length || 0,
            circuitBreaker: cb ? { state: cb.state, failures: cb.consecutiveFailures, nextRetryMs: cb.nextRetryDelay } : null
        };
    }
    res.json({ status: 'ok', uptime: Math.round(process.uptime()), sessions: statusRpt });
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

    for (const r of Object.values(ROLES)) {
        const st = sessionStates[r];
        const connected = !!(st && st.connected);
        allConnected = allConnected && connected;
        sessionsReport[r] = st ? {
            connected,
            queueDepth: st.queue?.length || 0,
            waitingForQr: !!st.qr,
        } : 'not_initialized';
        if (st?.qrDataUrl && !anyQrDataUrl) anyQrDataUrl = st.qrDataUrl;
    }

    res.json({
        ok: true,
        data: {
            connected: allConnected,
            qr: anyQrDataUrl || null,
            lastUpdate: new Date().toISOString(),
            sessionDir: SESSION_DIR,
            userData: { name: 'multi-bot', roles: sessionsReport }
        }
    });
});

// Reset session endpoint
app.post('/reset-session', authMiddleware, async (req, res) => {
    const { role } = req.body || {};

    if (!role || !Object.values(ROLES).includes(role)) {
        return res.status(400).json({ success: false, error: `Invalid role. Use: ${Object.values(ROLES).join(', ')}` });
    }

    const authPath = getAuthDir(role);
    try {
        // Clear local files
        if (fs.existsSync(authPath)) {
            fs.rmSync(authPath, { recursive: true, force: true });
        }

        // Clear MongoDB
        if (CONFIG.MONGO_URI) {
            const db = await getMongoDb();
            await db.collection(`auth_${role}`).deleteMany({});
        }

        // Close socket if exists
        if (sessions[role]) {
            try { sessions[role].end(); } catch (e) { /* ignore */ }
            delete sessions[role];
        }

        // Clear state
        if (sessionStates[role]) {
            sessionStates[role].connected = false;
            sessionStates[role].qr = null;
            sessionStates[role].qrDataUrl = null;
        }

        // Reinitialize
        setTimeout(() => initializeSession(role), 1500);

        res.json({ success: true, message: `Session for [${role}] cleared. Reconnecting...` });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Broadcast / Send Message
async function handleBroadcast(req, res) {
    try {
        const { text, targetGroupJid, jid, role } = req.body || {};
        let { jids } = req.body || {};

        if (!jids) jids = [];
        if (jid && !jids.includes(jid)) jids.push(jid);
        if (targetGroupJid && !jids.includes(targetGroupJid)) jids.push(targetGroupJid);

        if (jids.length === 0) {
            return res.status(400).json({ success: false, error: 'Missing jid(s) or targetGroupJid' });
        }
        if (!text || typeof text !== 'string' || text.length > CONFIG.MAX_TEXT_LENGTH) {
            return res.status(400).json({ success: false, error: 'Invalid or too long text content' });
        }

        const results = [];
        for (const targetJid of jids) {
            if (!validateJID(targetJid)) {
                results.push({ jid: targetJid, status: 'rejected', error: 'Invalid JID format' });
                continue;
            }
            const targetRole = Object.values(ROLES).includes(role) ? role : ROLES.DISPATCHER;
            const queueRes = await queueMessageAsync(targetRole, targetJid, text);
            results.push({ jid: targetJid, ...queueRes });
        }

        return res.json({ success: true, processed: results.length, details: results });
    } catch (err) {
        logger.error('[handleBroadcast] Error:', err);
        if (!res.headersSent) {
            res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
        }
    }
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
    console.log('\n🚀 Starting Taxi Multi-Bot System...');
    console.log(`📂 Auth Strategy: ${CONFIG.MONGO_URI ? 'MongoDB Atlas' : 'Local Filesystem'}`);

    // Validate existing sessions against expected phone numbers
    if (CONFIG.MONGO_URI) {
        console.log('🔍 Validating existing sessions...');
        const db = await getMongoDb();
        const expectedNumbers = {
            [ROLES.DISPATCHER]: CONFIG.WHATSAPP_BOT_NUMBER_ADMIN,
            [ROLES.DRIVER]: CONFIG.WHATSAPP_BOT_NUMBER_DRIVER,
            [ROLES.PASSENGER]: CONFIG.WHATSAPP_BOT_NUMBER_PASSENGER,
        };

        for (const [role, expected] of Object.entries(expectedNumbers)) {
            if (!expected) continue;
            try {
                const collection = db.collection(`auth_${role}`);
                const credsDoc = await collection.findOne({ _id: 'creds' });
                const sessionsCount = await collection.countDocuments({ _id: { $regex: '^keys/sessions/' } });

                if (credsDoc?.value) {
                    const raw = typeof credsDoc.value === 'string' ? credsDoc.value : JSON.stringify(credsDoc.value);
                    const parsed = JSON.parse(raw, BufferJSON.reviver);
                    const storedPhone = parsed.creds?.me?.id;

                    if (storedPhone) {
                        console.log(`[${role}] 📱 MongoDB stored phone: ${storedPhone}`);
                        console.log(`[${role}] 🎯 Expected phone: ${expected}`);
                        console.log(`[${role}] 📦 Session docs in MongoDB: ${sessionsCount}`);

                        if (!storedPhone.startsWith(expected.replace(/^\+/, ''))) {
                            console.error(`[${role}] 🚨 WRONG SESSION: expected ${expected}, got ${storedPhone}. Clearing...`);
                            sendTelegramAlert(`🚨 *Wrong Phone Session (Startup)*\n*Role:* ${role}\n*Expected:* ${expected}\n*Got:* ${storedPhone}\nClearing.`);
                            await collection.deleteMany({});
                            const authPath = getAuthDir(role);
                            if (fs.existsSync(authPath)) fs.rmSync(authPath, { recursive: true, force: true });
                        } else {
                            console.log(`[${role}] ✅ Session validated: ${storedPhone} (${sessionsCount} key docs)`);
                        }
                    } else {
                        console.warn(`[${role}] ⚠️ No phone in stored creds — may need fresh QR. Doc keys: ${Object.keys(credsDoc).join(', ')}`);
                    }
                } else {
                    console.log(`[${role}] ℹ️ No creds doc found (_id='creds') — will need QR scan. Total docs: ${await collection.countDocuments({})}`);
                }
            } catch (e) {
                console.error(`[${role}] Session validation failed:`, e.message);
            }
        }
    }

    await initializeSession(ROLES.DISPATCHER);
    setTimeout(() => initializeSession(ROLES.DRIVER), 4000);
    setTimeout(() => initializeSession(ROLES.PASSENGER), 8000);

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
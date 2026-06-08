/**
 * session-manager.js
 * ============================================================
 * Production-Grade Session Manager
 * Handles Baileys initialization, state persistence, message queuing
 * ============================================================
 */

const {
    makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const { MongoClient } = require('mongodb');
const path = require('path');
const fs = require('fs');

class SessionManager {
    constructor(config, logger) {
        this.config = config;
        this.logger = logger;
        this.sessions = {};
        this.sessionStates = {};
        this.mongoClient = null;
        this.db = null;
        this.logs = {};
    }

    /**
     * Initialize all sessions
     */
    async initialize() {
        try {
            // Connect to MongoDB if configured
            if (this.config.MONGO_URI) {
                this.mongoClient = new MongoClient(this.config.MONGO_URI);
                await this.mongoClient.connect();
                this.db = this.mongoClient.db();
                this.logger.info('✅ Connected to MongoDB');
            }

            // Initialize each role
            await Promise.all([
                this.initializeSession('dispatcher'),
                this.initializeSession('driver'),
                this.initializeSession('passenger')
            ]);

            this.logger.info('✅ All sessions initialized');
        } catch (err) {
            this.logger.error('Failed to initialize SessionManager', { error: err.message });
            throw err;
        }
    }

    /**
     * Initialize a single session
     */
    async initializeSession(role) {
        try {
            this.logger.debug(`Initializing session: ${role}`);

            this.sessionStates[role] = {
                role,
                connected: false,
                connecting: true,
                qr: null,
                qrDataUrl: null,
                queue: [],
                isProcessing: false,
                userId: null,
                lastUpdate: new Date(),
                messageCount: 0,
                errorCount: 0
            };

            this.logs[role] = [];

            let state, saveCreds;

            if (this.config.MONGO_URI) {
                const collection = this.db.collection(`auth_${role}`);
                const mongoAuth = await this._initMongoDBAuthState(collection);
                state = mongoAuth.state;
                saveCreds = mongoAuth.saveCreds;
            } else {
                const { useMultiFileAuthState } = require('@whiskeysockets/baileys');
                const authDir = path.join(process.cwd(), 'sessions', `auth_${role}`);
                if (!fs.existsSync(authDir)) {
                    fs.mkdirSync(authDir, { recursive: true });
                }
                const fileAuth = await useMultiFileAuthState(authDir);
                state = fileAuth.state;
                saveCreds = fileAuth.saveCreds;
            }

            const { version, isLatest } = await fetchLatestBaileysVersion();

            this.logger.info(`Creating socket for ${role}`, { version: version.join('.') });

            const sock = makeWASocket({
                version,
                printQRInTerminal: false,
                auth: state,
                browser: ['TaxiPro', 'Chrome', '10.0.0'],
                syncFullHistory: false,
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                keepAliveIntervalMs: 25000,
                generateHighQualityLinkPreview: false,
                logger: { info: () => {}, error: () => {}, warn: () => {}, trace: () => {} }
            });

            // ============ CREDENTIALS ============
            sock.ev.on('creds.update', saveCreds);

            // ============ CONNECTION UPDATES ============
            sock.ev.on('connection.update', async (update) => {
                await this._handleConnectionUpdate(role, update);
            });

            // ============ INCOMING MESSAGES ============
            sock.ev.on('messages.upsert', async (event) => {
                await this._handleIncomingMessages(role, event);
            });

            // ============ MESSAGE STATUS UPDATES ============
            sock.ev.on('messages.update', (updates) => {
                for (const update of Array.isArray(updates) ? updates : [updates]) {
                    if (update.key?.id) {
                        this._log(role, 'message_status_update', {
                            id: update.key.id,
                            status: update.status
                        });
                    }
                }
            });

            this.sessions[role] = sock;
            this._log(role, 'session_initialized', { role });

        } catch (err) {
            this.logger.error(`Failed to initialize session: ${role}`, { error: err.message });
            this._log(role, 'initialization_error', { error: err.message });
            throw err;
        }
    }

    /**
     * Handle connection updates
     */
    async _handleConnectionUpdate(role, update) {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            this.sessionStates[role].qr = qr;
            this.logger.debug(`QR generated for ${role}`);
            this._log(role, 'qr_generated', {});
        }

        if (connection === 'connecting') {
            this.sessionStates[role].connecting = true;
            this._log(role, 'connecting', {});
        }

        if (connection === 'open') {
            this.sessionStates[role].connected = true;
            this.sessionStates[role].connecting = false;
            this.sessionStates[role].qr = null;
            this.sessionStates[role].userId = this.sessions[role]?.user?.id || null;
            this._log(role, 'connected', { userId: this.sessionStates[role].userId });
            this.logger.info(`🟢 [${role}] Connected!`);
            await this._processQueue(role);
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

            this.sessionStates[role].connected = false;
            this.sessionStates[role].connecting = false;
            this.sessionStates[role].qr = null;

            this.logger.warn(`🔴 [${role}] Disconnected`, { statusCode, shouldReconnect });
            this._log(role, 'disconnected', { statusCode, shouldReconnect });

            if (shouldReconnect) {
                this.logger.info(`🔄 [${role}] Reconnecting in 5 seconds...`);
                setTimeout(() => this.initializeSession(role), 5000);
            } else {
                this.logger.warn(`❌ [${role}] Logged out. Rescan QR.`);
                await this._clearSessionData(role);
                setTimeout(() => this.initializeSession(role), 3000);
            }
        }
    }

    /**
     * Handle incoming messages
     */
    async _handleIncomingMessages(role, { messages, type }) {
        if (type !== 'notify') return;

        for (const msg of messages) {
            if (!msg.message || msg.key.fromMe) continue;

            const remoteJid = msg.key.remoteJid;
            const pushName = msg.pushName || 'Unknown';

            this._log(role, 'message_received', {
                jid: remoteJid,
                sender: pushName
            });
        }
    }

    /**
     * Send a message
     */
    async sendMessage(role, jid, text) {
        return new Promise((resolve) => {
            const targetRole = this.sessions[role] ? role : 'dispatcher';

            if (!this.sessionStates[targetRole]?.connected) {
                return resolve({
                    ok: false,
                    error: `Session ${targetRole} not connected`,
                    status: 'failed'
                });
            }

            this.sessionStates[targetRole].queue.push({
                jid,
                text,
                attempt: 1,
                resolve,
                addedAt: new Date()
            });

            this._processQueue(targetRole);
        });
    }

    /**
     * Broadcast message to multiple recipients
     */
    async broadcastMessage(role, jids, text) {
        const results = [];

        for (const jid of jids) {
            const result = await this.sendMessage(role, jid, text);
            results.push({ jid, ...result });
        }

        return results;
    }

    /**
     * Process message queue
     */
    async _processQueue(role) {
        const state = this.sessionStates[role];
        const sock = this.sessions[role];

        if (!state || state.isProcessing || !state.connected || state.queue.length === 0) {
            return;
        }

        state.isProcessing = true;

        try {
            while (state.queue.length > 0 && state.connected) {
                const chunk = state.queue.splice(0, this.config.CONCURRENCY_LIMIT);
                const promises = chunk.map(task => this._sendMessageTask(role, sock, task));
                await Promise.allSettled(promises);

                if (state.queue.length > 0) {
                    await new Promise(r => setTimeout(r, 1000));
                }
            }
        } finally {
            state.isProcessing = false;
        }
    }

    /**
     * Send single message task
     */
    async _sendMessageTask(role, sock, task) {
        const { jid, text, attempt, resolve } = task;

        try {
            const msgPayload = typeof text === 'object' ? text : { text };
            const sent = await sock.sendMessage(jid, msgPayload);

            this.sessionStates[role].messageCount++;
            this._log(role, 'message_sent', {
                jid,
                messageId: sent?.key?.id
            });

            this.logger.debug(`✅ [${role}] Sent to ${jid}`);
            resolve({ ok: true, messageId: sent?.key?.id });

        } catch (err) {
            this.sessionStates[role].errorCount++;

            if (attempt < this.config.RETRY_ATTEMPTS) {
                const delay = this.config.RETRY_BASE_DELAY * Math.pow(2, attempt - 1);
                this.logger.warn(`⏳ [${role}] Retrying ${jid}`, { attempt: attempt + 1, delay });

                setTimeout(() => {
                    if (this.sessionStates[role]) {
                        this.sessionStates[role].queue.push({
                            jid,
                            text,
                            attempt: attempt + 1,
                            resolve,
                            addedAt: new Date()
                        });
                        this._processQueue(role);
                    }
                }, delay);

            } else {
                this.logger.error(`❌ [${role}] Failed to send to ${jid}`, { error: err.message });
                this._log(role, 'message_failed', {
                    jid,
                    error: err.message,
                    attempts: attempt
                });
                resolve({ ok: false, error: err.message });
            }
        }
    }

    /**
     * Reset session (logout & rescan QR)
     */
    async resetSession(role) {
        try {
            await this._clearSessionData(role);
            await this.initializeSession(role);
            this.logger.info(`✅ Session ${role} reset`);
        } catch (err) {
            this.logger.error(`Failed to reset session ${role}`, { error: err.message });
            throw err;
        }
    }

    /**
     * Logout session (clear everything)
     */
    async logout(role) {
        try {
            if (this.sessions[role]) {
                await this.sessions[role].logout();
            }
            await this._clearSessionData(role);
            this.sessionStates[role].connected = false;
            this.logger.info(`✅ Session ${role} logged out`);
        } catch (err) {
            this.logger.error(`Failed to logout session ${role}`, { error: err.message });
            throw err;
        }
    }

    /**
     * Clear session data from MongoDB and filesystem
     */
    async _clearSessionData(role) {
        try {
            // Clear MongoDB
            if (this.db) {
                await this.db.collection(`auth_${role}`).deleteMany({});
                this.logger.debug(`MongoDB collection for ${role} cleared`);
            }

            // Clear filesystem
            const authDir = path.join(process.cwd(), 'sessions', `auth_${role}`);
            if (fs.existsSync(authDir)) {
                fs.rmSync(authDir, { recursive: true, force: true });
                this.logger.debug(`Filesystem session for ${role} cleared`);
            }
        } catch (err) {
            this.logger.warn(`Failed to clear session data for ${role}`, { error: err.message });
        }
    }

    /**
     * Get MongoDB auth state
     */
    async _initMongoDBAuthState(collection) {
        const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');

        const readData = async (id) => {
            try {
                const doc = await collection.findOne({ _id: id });
                return doc?.value ? JSON.parse(doc.value, BufferJSON.reviver) : null;
            } catch (err) {
                this.logger.error(`MongoDB read error for ${id}`, { error: err.message });
                return null;
            }
        };

        const writeData = async (id, data) => {
            try {
                await collection.updateOne(
                    { _id: id },
                    {
                        $set: {
                            value: JSON.stringify(data, BufferJSON.replacer),
                            updatedAt: new Date()
                        }
                    },
                    { upsert: true }
                );
            } catch (err) {
                this.logger.error(`MongoDB write error for ${id}`, { error: err.message });
            }
        };

        const removeData = async (id) => {
            try {
                await collection.deleteOne({ _id: id });
            } catch (err) {
                this.logger.error(`MongoDB delete error for ${id}`, { error: err.message });
            }
        };

        const creds = (await readData('creds')) || initAuthCreds();

        return {
            state: {
                creds,
                keys: {
                    get: async (type, ids) => {
                        const data = {};
                        for (const id of ids) {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        }
                        return data;
                    },
                    set: async (data) => {
                        for (const [type, ids] of Object.entries(data)) {
                            for (const [id, value] of Object.entries(ids || {})) {
                                const docId = `${type}-${id}`;
                                if (value) {
                                    await writeData(docId, value);
                                } else {
                                    await removeData(docId);
                                }
                            }
                        }
                    }
                }
            },
            saveCreds: async () => {
                await writeData('creds', creds);
            }
        };
    }

    /**
     * Get session status
     */
    getSession(role) {
        const state = this.sessionStates[role];
        if (!state) return null;

        return {
            role,
            connected: state.connected,
            connecting: state.connecting,
            qr: state.qr ? 'PRESENT' : null,
            userId: state.userId,
            queueDepth: state.queue.length,
            messageCount: state.messageCount,
            errorCount: state.errorCount,
            lastUpdate: state.lastUpdate
        };
    }

    /**
     * Get all sessions
     */
    getAllSessions() {
        const result = {};
        for (const role of Object.keys(this.sessionStates)) {
            result[role] = this.getSession(role);
        }
        return result;
    }

    /**
     * Get session logs
     */
    getSessionLogs(role) {
        return this.logs[role] || [];
    }

    /**
     * Internal logging
     */
    _log(role, event, data = {}) {
        const log = {
            timestamp: new Date().toISOString(),
            event,
            data
        };

        if (!this.logs[role]) {
            this.logs[role] = [];
        }

        this.logs[role].push(log);

        // Keep only last 1000 logs per role
        if (this.logs[role].length > 1000) {
            this.logs[role].shift();
        }
    }

    /**
     * Shutdown
     */
    async shutdown() {
        try {
            for (const role of Object.keys(this.sessions)) {
                if (this.sessions[role]) {
                    await this.sessions[role].end();
                }
            }

            if (this.mongoClient) {
                await this.mongoClient.close();
            }

            this.logger.info('✅ SessionManager shut down');
        } catch (err) {
            this.logger.error('Shutdown error', { error: err.message });
        }
    }
}

module.exports = SessionManager;

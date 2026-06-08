/**
 * websocket-manager.js
 * ============================================================
 * WebSocket Management for Live Updates
 * ============================================================
 */

class WebSocketManager {
    constructor(logger) {
        this.logger = logger;
        this.clients = new Set();
        this.messageBuffer = [];
    }

    /**
     * Initialize WebSocket server
     */
    initialize(wss, sessionManager, qrManager, config, logger) {
        this.wss = wss;
        this.sessionManager = sessionManager;
        this.qrManager = qrManager;
        this.config = config;

        wss.on('connection', (ws) => {
            this.logger.debug('WebSocket client connected');
            this.clients.add(ws);

            // Send initial status
            this._sendToClient(ws, {
                type: 'init',
                data: sessionManager.getAllSessions()
            });

            ws.on('message', (rawData) => {
                try {
                    const message = JSON.parse(rawData);
                    this._handleClientMessage(ws, message);
                } catch (err) {
                    this.logger.warn('Invalid WebSocket message', { error: err.message });
                }
            });

            ws.on('close', () => {
                this.clients.delete(ws);
                this.logger.debug('WebSocket client disconnected');
            });

            ws.on('error', (err) => {
                this.logger.error('WebSocket error', { error: err.message });
                this.clients.delete(ws);
            });
        });

        // Broadcast session updates every 5 seconds
        setInterval(() => {
            this._broadcastSessionStatus();
        }, 5000);
    }

    /**
     * Handle client messages
     */
    _handleClientMessage(ws, message) {
        const { type, role, data } = message;

        switch (type) {
            case 'ping':
                this._sendToClient(ws, { type: 'pong', timestamp: new Date().toISOString() });
                break;

            case 'get_status':
                const sessions = this.sessionManager.getAllSessions();
                this._sendToClient(ws, { type: 'status', data: sessions });
                break;

            case 'get_qr':
                if (role) {
                    const qr = this.qrManager.getQR(role);
                    this._sendToClient(ws, { type: 'qr', role, present: !!qr });
                }
                break;

            case 'get_logs':
                if (role) {
                    const logs = this.sessionManager.getSessionLogs(role);
                    this._sendToClient(ws, { type: 'logs', role, data: logs.slice(-100) });
                }
                break;

            default:
                this.logger.debug('Unknown WebSocket message type', { type });
        }
    }

    /**
     * Broadcast session status to all clients
     */
    _broadcastSessionStatus() {
        const sessions = this.sessionManager.getAllSessions();
        const message = JSON.stringify({
            type: 'session_update',
            data: sessions,
            timestamp: new Date().toISOString()
        });

        for (const client of this.clients) {
            if (client.readyState === 1) { // OPEN
                try {
                    client.send(message);
                } catch (err) {
                    this.logger.debug('Failed to send to client', { error: err.message });
                }
            }
        }
    }

    /**
     * Notify all clients of new QR
     */
    broadcastQR(role) {
        const message = JSON.stringify({
            type: 'qr_generated',
            role,
            timestamp: new Date().toISOString()
        });

        for (const client of this.clients) {
            if (client.readyState === 1) {
                try {
                    client.send(message);
                } catch (err) {
                    this.logger.debug('Failed to send QR to client', { error: err.message });
                }
            }
        }
    }

    /**
     * Notify all clients of connection change
     */
    broadcastConnectionChange(role, connected) {
        const message = JSON.stringify({
            type: 'connection_change',
            role,
            connected,
            timestamp: new Date().toISOString()
        });

        for (const client of this.clients) {
            if (client.readyState === 1) {
                try {
                    client.send(message);
                } catch (err) {
                    this.logger.debug('Failed to send connection update to client', { error: err.message });
                }
            }
        }
    }

    /**
     * Send message to single client
     */
    _sendToClient(ws, data) {
        if (ws.readyState === 1) { // OPEN
            try {
                ws.send(JSON.stringify(data));
            } catch (err) {
                this.logger.debug('Failed to send to client', { error: err.message });
            }
        }
    }

    /**
     * Get connected clients count
     */
    getClientCount() {
        return this.clients.size;
    }
}

module.exports = WebSocketManager;

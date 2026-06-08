# 🚕 Taxi Bridge — Production-Grade WhatsApp Multi-Session Manager

A complete production-ready WhatsApp bridge system with **QR Dashboard**, **MongoDB persistence**, **WebSocket live updates**, **auto-reconnect**, and **comprehensive monitoring**.

## 🎯 Features

✅ **Multi-Session Management** — dispatcher, driver, passenger roles  
✅ **QR Dashboard** — Beautiful React-based web interface  
✅ **MongoDB Persistence** — Sessions survive restarts  
✅ **WebSocket Live Updates** — Real-time status monitoring  
✅ **Auto-Reconnect** — Automatic recovery with exponential backoff  
✅ **Health Monitoring** — System diagnostics & alerts  
✅ **API Endpoints** — RESTful API for all operations  
✅ **Rate Limiting** — Built-in request throttling  
✅ **Error Handling** — Comprehensive error recovery  
✅ **Production-Ready** — Ready for Render deployment  
✅ **No Local Files** — Everything in MongoDB  
✅ **Telegram Alerts** — Optional error notifications  

## 📋 Architecture

```
┌─────────────────────────────────────────┐
│           Express Server (server.js)    │
│  - REST API endpoints                   │
│  - Rate limiting & Auth middleware      │
│  - WebSocket server setup               │
└──────────┬──────────────────────────────┘
           │
    ┌──────┴──────┬────────────┬──────────┐
    │             │            │          │
┌───▼──┐   ┌─────▼──┐   ┌─────▼──┐  ┌──▼──────┐
│Session│   │   QR  │   │WebSocket│  │ Health  │
│Manager│   │Manager│   │Manager  │  │ Check   │
└───┬──┘   └───────┘   └────┬─────┘  └───┬─────┘
    │                        │            │
    ├─────────────┬──────────┤            │
    │             │          │            │
┌───▼────────────────────────▼──────┐     │
│     MongoDB Atlas (Session Persistence) │
│     - Auth state                         │
│     - Credentials                        │
│     - Sync keys                          │
└──────────────────────────────────────┘
    │
    └─── Baileys WhatsApp Client
         - Multi-role support
         - Message queue
         - Auto-retry
```

## 🚀 Quick Start

### 1. Install Dependencies

```bash
cd bridge
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and set:
- `BRIDGE_API_KEY` — Your API key (generate a strong random string)
- `MONGODB_URI` — MongoDB Atlas connection string
- `PORT` — Server port (default: 3000)
- `CORS_ORIGINS` — Allowed origins (comma-separated)

### 3. Run Server

**Development:**
```bash
npm run dev
```

**Production:**
```bash
npm start
```

### 4. Access Dashboard

Open your browser: `http://localhost:3000/dashboard.html`

## 📊 Dashboard Features

### Sessions Tab
- ✅/❌ Connection status for each role
- 📊 Message queue depth
- 📈 Message count & error rate
- 🔗 Quick links to QR codes
- 🔄 Reset/Logout buttons

### Diagnostics Tab
- 💾 Memory usage & uptime
- 🌐 Connectivity checks (Internet, MongoDB)
- ⚠️ Issues & warnings
- 📊 System health metrics

### Logs Tab
- 📝 Real-time session logs
- 🔍 Searchable event history
- 🎯 Per-role log filtering

## 🔌 API Endpoints

### Public Endpoints (No Auth)

**Health Check:**
```bash
GET /health
```

**QR Display (HTML):**
```bash
GET /qr?role=dispatcher
```

**QR Image (PNG):**
```bash
GET /api/qr/image?role=dispatcher
```

### Protected Endpoints (Require API Key)

Use header: `X-API-Key: your_api_key` or query param: `?key=your_api_key`

**Get All Sessions:**
```bash
GET /api/sessions
```

**Get Single Session:**
```bash
GET /api/sessions/:role
```

**Send Message:**
```bash
POST /api/send-message
{
  "jid": "1234567890@s.whatsapp.net",
  "text": "Hello World",
  "role": "dispatcher"
}
```

**Broadcast Message:**
```bash
POST /api/broadcast
{
  "jids": ["1234567890@s.whatsapp.net", "9876543210@s.whatsapp.net"],
  "text": "Hello Everyone",
  "role": "dispatcher"
}
```

**Reset Session:**
```bash
POST /api/reset-session
{
  "role": "driver"
}
```

**Logout Session:**
```bash
POST /api/logout
{
  "role": "passenger"
}
```

**Get Diagnostics:**
```bash
GET /api/health/diagnostics
```

**Get Session Logs:**
```bash
GET /api/logs/:role
```

## WebSocket Connection

Connect to: `ws://localhost:3000/ws` (or `wss://` for HTTPS)

### Client → Server Messages

```javascript
// Ping
{ type: 'ping' }

// Get Status
{ type: 'get_status' }

// Get QR
{ type: 'get_qr', role: 'dispatcher' }

// Get Logs
{ type: 'get_logs', role: 'driver' }
```

### Server → Client Messages

```javascript
// Session Update
{ type: 'session_update', data: { ... }, timestamp: '...' }

// QR Generated
{ type: 'qr_generated', role: 'dispatcher', timestamp: '...' }

// Connection Change
{ type: 'connection_change', role: 'driver', connected: true, timestamp: '...' }

// Pong
{ type: 'pong', timestamp: '...' }
```

## 🔐 Security

- ✅ API Key validation on all protected endpoints
- ✅ Rate limiting (300 req/min default)
- ✅ CORS protection with configurable origins
- ✅ Input validation on all API calls
- ✅ Secure MongoDB connection with credentials
- ✅ No sensitive data in logs
- ✅ SSRF protection on outbound requests

## 📦 MongoDB Collections

Each role gets its own collection:

- `auth_dispatcher` — Dispatcher session state
- `auth_driver` — Driver session state
- `auth_passenger` — Passenger session state

### Collection Structure

```javascript
{
  "_id": "creds | type-id",
  "value": "base64-encoded-json",
  "updatedAt": "2024-01-01T00:00:00Z"
}
```

## 🔄 Session Recovery

Auto-recovery runs every 5 minutes:

1. **Connection Check** — Verifies each session
2. **Exponential Backoff** — Increases delay on repeated failures
3. **Max Retries** — 5 consecutive failures max before manual intervention
4. **Force Recovery** — Available via POST `/api/recover/:role`

## 🏥 Health Monitoring

Runs every 30 seconds (configurable):

- ✅ Internet connectivity
- ✅ MongoDB connectivity
- ✅ Session status
- ✅ Memory usage
- ✅ Error rates
- ✅ Queue depths

**Access via:** `GET /health` or Dashboard → Diagnostics

## 🚀 Deployment to Render

### 1. Create Render Service

- Create new "Web Service" on Render.com
- Connect your GitHub repo
- Select branch

### 2. Configure Environment

Set these in Render Dashboard → Environment:

```
BRIDGE_API_KEY=your_api_key
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/db
NODE_ENV=production
PORT=3000
```

### 3. Set Build Command

```bash
npm install
```

### 4. Set Start Command

```bash
npm start
```

### 5. Deploy

Render will automatically:
- Install dependencies
- Start the server
- Monitor uptime
- Auto-redeploy on push

Your server will be available at: `https://your-app.onrender.com`

## 📊 Monitoring & Alerts

### Telegram Alerts (Optional)

Set in `.env`:
- `TELEGRAM_BOT_TOKEN` — Your bot token
- `TELEGRAM_CHAT_ID` — Chat ID to send alerts to

Alerts triggered on:
- 🔴 Session disconnection
- ❌ Message delivery failures
- 💥 Server crashes
- ⚠️ High error rates

## 🔍 Troubleshooting

### QR Not Appearing

1. Check: `GET /health`
2. Check server logs: `npm run dev`
3. Verify MongoDB connection in Environment
4. Try: `POST /api/reset-session` for the role

### Messages Not Sending

1. Check session status: `GET /api/sessions/dispatcher`
2. Verify JID format: `1234567890@s.whatsapp.net` (private) or `123-456@g.us` (group)
3. Check: `GET /api/health/diagnostics`
4. Inspect logs: `GET /api/logs/dispatcher`

### High Memory Usage

1. Check: `GET /api/health/diagnostics` → Memory
2. Clear old logs: Manual cleanup in MongoDB
3. Restart server: `npm start`
4. Check message queue depth: `GET /api/sessions`

### Connection Keeps Dropping

1. Verify stable internet connection
2. Check MongoDB latency
3. Enable Telegram alerts for detailed error messages
4. Increase `SESSION_RECOVERY_INTERVAL` in `.env`

## 📝 Configuration Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `BRIDGE_API_KEY` | required | API authentication key |
| `MONGODB_URI` | required | MongoDB connection string |
| `NODE_ENV` | production | Environment mode |
| `PORT` | 3000 | Server port |
| `CORS_ORIGINS` | * | CORS whitelist |
| `HEALTH_CHECK_INTERVAL` | 30000 | Health check frequency (ms) |
| `SESSION_RECOVERY_INTERVAL` | 300000 | Recovery check frequency (ms) |
| `QR_EXPIRY_TIME` | 60000 | QR code expiry (ms) |

## 🔧 File Structure

```
bridge/
├── server.js                  # Main Express server
├── session-manager.js         # Baileys session handling
├── qr-manager.js              # QR code management
├── websocket-manager.js       # WebSocket server
├── health-check.js            # System monitoring
├── session-recovery.js        # Auto-recovery
├── mongo-auth-state.js        # MongoDB auth adapter
├── multi-bot.js               # Legacy (backward compatible)
├── package.json               # Dependencies
├── .env                       # Configuration
├── .env.example               # Template
├── public/
│   └── dashboard.html         # React dashboard
└── sessions/                  # Local session files (fallback)
```

## 🛠️ Advanced Usage

### Custom Message Handling

Edit `session-manager.js` → `_handleIncomingMessages()`

### Custom Logging

Edit `server.js` → `Logger` class

### Custom Recovery Logic

Edit `session-recovery.js` → `_checkAndRecover()`

## 📄 License

Proprietary — Taxi Pro System

## 🤝 Support

For issues, refer to:
1. Check logs via Dashboard
2. Run diagnostics: `GET /api/health/diagnostics`
3. Review error messages in MongoDB
4. Check Telegram alerts (if configured)

## ✅ Production Checklist

- [x] MongoDB Atlas connection verified
- [x] API key strong & secure
- [x] CORS origins configured
- [x] Telegram alerts setup (optional)
- [x] Environment variables set
- [x] Health monitoring enabled
- [x] Rate limiting configured
- [x] Error handling comprehensive
- [x] Logs configured
- [x] Dashboard accessible
- [x] All endpoints tested
- [x] Deployment tested

---

**Version:** 3.0.0  
**Last Updated:** 2024-06-02  
**Status:** ✅ Production Ready

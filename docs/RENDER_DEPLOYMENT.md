# 🚀 Render Deployment Guide – WhatsApp Bridge

> Step-by-step guide to deploy the `bridge/` Node.js service to [Render](https://render.com)
> and wire it to the GAS backend + frontend.

---

## 📋 Prerequisites

- A GitHub account with the TAXIWORK repo
- A Render account (free tier is enough, with a credit card on file to prevent sleep)
- A MongoDB Atlas free-tier cluster (M0) for session persistence
- The WhatsApp account(s) you want to use, with **two-factor auth DISABLED** (required by Baileys)

---

## 1. Create the MongoDB Cluster

1. Go to [https://www.mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas) and create a free M0 cluster
2. **Database Access** → add user `bridge-user` with a strong password
3. **Network Access** → add IP `0.0.0.0/0` (Render's IPs are dynamic)
4. Copy the connection string – it looks like:
   ```
   mongodb+srv://bridge-user:<password>@taxibot-cluster.xxxx.mongodb.net/bridge?retryWrites=true&w=majority
   ```
5. Keep this for step 3.

---

## 2. Push the Bridge to GitHub

The `bridge/` directory is part of the TAXIWORK monorepo. The repository-root
`render.yaml` is the single Render Blueprint and sets `rootDir: bridge`.

```bash
git add render.yaml bridge/
git commit -m "chore(bridge): ready for Render deploy"
git push origin main
```

> ⚠️ **Do not commit `.env` files or the `auth_state/` folder** – both are git-ignored but double-check.

---

## 3. Create the Render Service

### 3.1 New Web Service

1. Open [https://dashboard.render.com](https://dashboard.render.com)
2. **New +** → **Blueprint** (uses `render.yaml`)
3. Connect to the TAXIWORK GitHub repo
4. Render reads the repository-root `render.yaml` and proposes the
   `whatsapp-taxi-bridge` web service.
5. Click **Apply** to provision

### 3.2 Set the Environment Variables

In the **whatsapp-taxi-bridge** service → **Environment** tab, set:

| Key | Value | Notes |
|-----|-------|-------|
| `NODE_ENV` | `production` | Already set by render.yaml |
| `PORT` | `10000` | Already set by render.yaml |
| `MONGODB_URI` | *(your connection string from step 1)* | **Required for session persistence** |
| `BRIDGE_API_KEY` | *(generate a strong random key)* | e.g. `txBridge_aB3xY9zK...` (32+ chars) |
| `GAS_SCRIPT_URL` | *(your GAS Web App URL)* | The same one used in `VITE_WEBAPP_URL` |
| `CORS_ORIGINS` | `https://taxi-pro-il.netlify.app,https://taxipro-il.netlify.app,https://admenachem-il.netlify.app` | The three production web apps |
| `RENDER_URL` | `https://whatsapp-taxi-bridge.onrender.com` | The URL Render assigned you (use the real one) |

Generate a strong key with:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### 3.3 Set the Keep-Alive Cron

In the **keep-alive-ping** service → **Environment** tab, set:

| Key | Value |
|-----|-------|
| `BRIDGE_URL` | *(the URL of whatsapp-taxi-bridge from step 3.2)* |

This cron pings the bridge every 10 minutes to keep the free-tier instance awake.

---

## 4. Verify Deployment

### 4.1 Check the health endpoint

```bash
curl https://whatsapp-taxi-bridge.onrender.com/health
```

You should get JSON like:
```json
{
  "healthy": true,
  "allConnected": false,
  "uptime": 42,
  "sessions": { "dispatcher": { "connected": false, ... } },
  "stats": { "queueSize": 0, "messageCount": 0, "errorCount": 0, "errorRate": "0%" }
}
```

### 4.2 Get the QR code

Open in a browser:
```
https://whatsapp-taxi-bridge.onrender.com/qr?role=dispatcher
```

You should see a QR code. Scan it with WhatsApp → Settings → Linked Devices → Link a Device.

> 🔁 The page auto-refreshes every 30 seconds, and the QR rotates every 60 seconds.
> The role can be `dispatcher`, `driver` or `passenger` – each one becomes a separate bot session.

### 4.3 Check the diagnostics

```bash
curl -H "x-api-key: YOUR_BRIDGE_API_KEY" \
  https://whatsapp-taxi-bridge.onrender.com/api/health/diagnostics
```

Should return session state, internet status, MongoDB ping, memory usage, etc.

---

## 5. Wire the Bridge into the Frontend

### 5.1 Add the URL to the frontend `.env`

```env
VITE_WHATSAPP_RENDER_URL=https://whatsapp-taxi-bridge.onrender.com
```

The `DEFAULT_RENDER_URL` constant in `services/api.ts` already has a hardcoded fallback
(`https://taxi-jer8.onrender.com`) but you should override it with your own URL.

### 5.2 Add the same key to GAS Settings Sheet

In the Google Sheet that backs the GAS backend, find the `Settings` tab and set:

| Setting | Value |
|---------|-------|
| `WHATSAPP_RENDER_URL` | `https://whatsapp-taxi-bridge.onrender.com` |
| `BRIDGE_API_KEY` | *(same key as in 5.1)* |

GAS uses these to call the bridge via `UrlFetchApp`.

### 5.3 Verify the Admin widget shows the URL

Open the admin dashboard → the top-right **ServerStatusWidget** should now show the
Render URL as a small cloud badge.

---

## 6. Send a Test Message

From the admin dashboard:

1. Open any order details
2. Click **Resend to WhatsApp** (or trigger an OTP)
3. The bridge will receive a `POST /api/send-message` from GAS
4. The driver group on WhatsApp should receive the message within 2–3 seconds

If nothing arrives, check the Render logs:
- Render dashboard → whatsapp-taxi-bridge → **Logs** tab
- Look for `[ERROR]` entries mentioning the message

---

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| Service won't boot | `BRIDGE_API_KEY` is empty or `dev_key` | Set a strong key in Render env |
| Health endpoint returns 503 | Bridge is starting up or sessions are down | Wait 30 s, check `/api/sessions` |
| QR code never appears | MongoDB connection failed | Check `MONGODB_URI` and Atlas IP allowlist |
| Messages not delivered | Bridge API key mismatch | Ensure the same key in frontend, GAS, and Render |
| Free-tier sleep | No traffic for 15 min | Confirm the cron is running (see step 3.3) |
| 403 from GAS to bridge | `BRIDGE_API_KEY` masked as `[HIDDEN]` | Clear the cell in the Settings sheet and re-enter |
| CORS error from frontend | `CORS_ORIGINS` doesn't include your Netlify domain | Set `CORS_ORIGINS` to `*` (or the exact origin) |

---

## 8. Production Hardening Checklist

- [ ] Bridge API key is **at least 32 random chars**
- [ ] MongoDB Atlas user has **least-privilege** access
- [ ] `CORS_ORIGINS` is set to **the exact Netlify domain(s)**
- [ ] Bridge has been **warmed up** (first scan) within the last 14 days
- [ ] `keep-alive-ping` cron is **enabled** in Render
- [ ] Telegram bot receives alerts when bridge goes down
- [ ] Render billing is on a **paid plan** if you need 24/7 uptime

---

## 9. Useful Endpoints Reference

| Endpoint | Auth | Purpose |
|----------|------|---------|
| `GET /health` | Public | Render health check, returns 200/503 |
| `GET /qr?role=X` | Public | HTML page with auto-refreshing QR |
| `GET /api/qr/image?role=X` | Public (rate-limited) | PNG image of the QR |
| `GET /api/sessions` | API key | All sessions state |
| `GET /api/sessions/:role` | API key | Single session state |
| `POST /api/send-message` | API key | Send WhatsApp message |
| `POST /api/broadcast` | API key | Send to many JIDs |
| `POST /api/reset-session` | API key | Logout and re-scan |
| `POST /api/logout` | API key | Logout completely |
| `GET /api/health/diagnostics` | API key | Detailed system info |
| `GET /api/logs/:role` | API key | Session-specific logs |

---

## 10. Quick Reference

- **Render dashboard:** https://dashboard.render.com
- **Bridge health:** `https://<your-service>.onrender.com/health`
- **QR login page:** `https://<your-service>.onrender.com/qr?role=dispatcher`
- **Logs:** Render dashboard → Service → **Logs**
- **MongoDB:** https://cloud.mongodb.com

For more details on the architecture, see [architecture.md](./architecture.md).

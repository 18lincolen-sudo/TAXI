# 🚀 Deployment Guide — Render Hosting

Complete step-by-step guide to deploy the Taxi Bridge to Render (free tier).

## Prerequisites

✅ Render.com account (free)  
✅ GitHub repository with taxi bridge code  
✅ MongoDB Atlas account (free)  
✅ Strong API key (generate random string)  

## Step 1: Prepare MongoDB Atlas

### 1.1 Create MongoDB Atlas Cluster

1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Sign up / Log in
3. Create new project: "Taxi Bridge"
4. Create cluster:
   - Provider: AWS
   - Region: Choose closest to your location
   - Tier: **M0 (Free)**
5. Wait for cluster to provision (5-10 minutes)

### 1.2 Create Database User

1. Go to "Database Access"
2. Click "Add New Database User"
3. Set:
   - Username: `taxi_bridge`
   - Password: Generate & copy (keep safe!)
   - Role: Read and Write any database
4. Click "Create User"

### 1.3 Whitelist IPs

1. Go to "Network Access"
2. Click "Add IP Address"
3. Select "Allow access from anywhere" (Render uses dynamic IPs)
4. Confirm

### 1.4 Get Connection String

1. Go to "Databases" → Cluster → "Connect"
2. Choose "Connect your application"
3. Select "Node.js" driver
4. Copy connection string
5. Replace `<username>` and `<password>` with your credentials
6. Add database name: `/whatsapp-sessions?appName=TAXI`

**Example:**
```
mongodb+srv://taxi_bridge:your_password@cluster0.abc123.mongodb.net/whatsapp-sessions?appName=TAXI
```

## Step 2: Prepare GitHub Repository

### 2.1 Push Code to GitHub

```bash
cd bridge
git add .
git commit -m "Add production bridge system"
git push origin main
```

Make sure `.env` is in `.gitignore` (it should be):

```bash
# bridge/.gitignore
.env
.env.local
node_modules/
```

### 2.2 Verify File Structure

```
bridge/
├── server.js
├── session-manager.js
├── qr-manager.js
├── websocket-manager.js
├── health-check.js
├── session-recovery.js
├── mongo-auth-state.js
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── public/
│   └── dashboard.html
└── sessions/
```

## Step 3: Create Render Service

### 3.1 Go to Render Dashboard

1. Sign in to [Render](https://render.com)
2. Click "New +" → "Web Service"

### 3.2 Connect GitHub

1. Select "GitHub"
2. Authorize Render to access your repo
3. Select your repository
4. Select branch: `main` (or your branch)

### 3.3 Configure Service

1. **Name:** `taxi-bridge` (or your preference)
2. **Region:** Choose closest to your users
3. **Branch:** `main`
4. **Root Directory:** `bridge` (if taxi bridge is in subdirectory)
5. **Runtime:** `Node`
6. **Build Command:** `npm install`
7. **Start Command:** `npm start`
8. **Plan:** `Free`

### 3.4 Add Environment Variables

Click "Add Environment Variable" for each:

| Key | Value |
|-----|-------|
| `BRIDGE_API_KEY` | `generate_random_string_here` |
| `MONGODB_URI` | `mongodb+srv://taxi_bridge:password@cluster0.xxx.mongodb.net/whatsapp-sessions?appName=TAXI` |
| `NODE_ENV` | `production` |
| `PORT` | `3000` |
| `CORS_ORIGINS` | `https://yourdomain.com,https://app.yourdomain.com` |
| `RENDER_URL` | `https://taxi-bridge.onrender.com` (auto-filled) |
| `TELEGRAM_BOT_TOKEN` | (optional) Your Telegram bot token |
| `TELEGRAM_CHAT_ID` | (optional) Your Telegram chat ID |

### 3.5 Deploy

Click "Create Web Service"

**Wait:** Render will:
1. Clone your repository
2. Install dependencies
3. Start the server
4. Monitor uptime

This takes 2-5 minutes.

## Step 4: Verify Deployment

### 4.1 Check Status

1. Wait for "Live" badge (green)
2. Your service URL: `https://taxi-bridge.onrender.com`

### 4.2 Test Endpoints

```bash
# Health check
curl https://taxi-bridge.onrender.com/health

# QR page
open https://taxi-bridge.onrender.com/qr?role=dispatcher&key=YOUR_API_KEY

# Dashboard
open https://taxi-bridge.onrender.com/dashboard.html
```

### 4.3 Monitor Logs

Render dashboard shows real-time logs. Check for:
```
✅ Connected to MongoDB
✅ Server running on port 3000
✅ Session Manager initialized
```

## Step 5: Configure QR Dashboard Access

### 5.1 Update CORS Settings

If accessing from your frontend, add to `.env`:

```
CORS_ORIGINS=https://yourdomain.com,https://app.yourdomain.com,https://taxi-bridge.onrender.com
```

Redeploy:
```bash
git add .
git commit -m "Update CORS origins"
git push origin main
```

Render auto-deploys on push.

### 5.2 Share Dashboard Link

Give this to your team:
```
https://taxi-bridge.onrender.com/dashboard.html
```

## Step 6: Setup Telegram Alerts (Optional)

### 6.1 Create Telegram Bot

1. Open Telegram
2. Search for `@BotFather`
3. Click `/newbot`
4. Choose name & username
5. Copy bot token
6. Send: `/start` to your bot
7. Note your chat ID

### 6.2 Update Environment Variables

Add to Render environment:

| Key | Value |
|-----|-------|
| `TELEGRAM_BOT_TOKEN` | Your bot token |
| `TELEGRAM_CHAT_ID` | Your chat ID |

Render auto-redeploys.

You'll now get alerts for:
- ❌ Session disconnections
- 💥 Server crashes
- ⚠️ High error rates

## Step 7: Monitor & Maintain

### 7.1 Health Monitoring

Dashboard automatically shows:
- Session status (Connected/Disconnected)
- Memory usage
- Message queue depth
- Error rates

Access: `https://taxi-bridge.onrender.com/dashboard.html`

### 7.2 View Logs

**In Render Dashboard:**
1. Select your service
2. Go to "Logs"
3. Real-time streaming

**Via API:**
```bash
curl -H "X-API-Key: YOUR_API_KEY" \
  https://taxi-bridge.onrender.com/api/logs/dispatcher
```

### 7.3 Common Issues

**Problem:** "MongoDB connection failed"
- **Fix:** Verify `MONGODB_URI` in Environment Variables
- **Check:** Can your IP access MongoDB? (Network Access → Add IP)

**Problem:** "QR code not appearing"
- **Fix:** Try reset: `POST /api/reset-session` with role
- **Check:** Use `GET /api/health/diagnostics`

**Problem:** "Messages not sending"
- **Fix:** Verify JID format
- **Check:** Logs for error details

### 7.4 Auto-Redeploy

Every time you push to GitHub:

```bash
git add .
git commit -m "Update description"
git push origin main
```

Render automatically:
1. Pulls latest code
2. Installs dependencies
3. Restarts server
4. Maintains uptime (sessions survive!)

## Step 8: Production Best Practices

### 8.1 Security

✅ Use strong API key (min 32 chars)  
✅ Keep `BRIDGE_API_KEY` secret (never commit)  
✅ Use HTTPS everywhere  
✅ Enable MongoDB IP whitelist restrictions  
✅ Monitor logs for suspicious activity  
✅ Set CORS_ORIGINS to your domains only  

### 8.2 Performance

✅ Monitor memory usage (Dashboard → Diagnostics)  
✅ Check queue depths regularly  
✅ Monitor error rates  
✅ Review MongoDB connection stats  
✅ Keep `SESSION_RECOVERY_INTERVAL` at 5 minutes  

### 8.3 Reliability

✅ Health checks every 30 seconds (automatic)  
✅ Auto-recovery enabled (automatic)  
✅ Session persistence in MongoDB (survives restarts)  
✅ Exponential backoff on errors (automatic)  
✅ Telegram alerts for critical issues (if configured)  

### 8.4 Scaling

For higher volume:

1. **Upgrade MongoDB:**
   - אם נדרש עומס גבוה יותר, תתריע

2. **Upgrade Render Plan:**
   - Switch from Free to Standard
   - Gets more CPU/memory
   - Improves message throughput

3. **Monitor:**
   - Check logs for bottlenecks
   - Monitor queue depths
   - Track error rates

## Troubleshooting Deployment

### Server Won't Start

**Check logs:**
```
Render Dashboard → Your Service → Logs
```

**Common causes:**
- Missing `MONGODB_URI`
- Invalid `BRIDGE_API_KEY`
- Port 3000 already in use

### Sessions Lost After Restart

**This should NOT happen** — if it does:

1. Verify `MONGODB_URI` is correct
2. Check MongoDB cluster is accessible
3. Ensure IP whitelist allows Render
4. Check MongoDB database `whatsapp-sessions` exists
5. Review collection `auth_dispatcher`, etc.

### High Memory Usage

**Monitor:**
```bash
curl -H "X-API-Key: YOUR_API_KEY" \
  https://taxi-bridge.onrender.com/api/health/diagnostics
```

**If >500MB:**
1. Check message queue depth
2. Review error logs for leaks
3. Manually clear old logs in MongoDB
4. Restart service (free tier allows this)

### Connection Timeouts

**Check:**
1. MongoDB latency (Render Dashboard)
2. Network connectivity (health check)
3. Message queue depth (should be <100)
4. Error rate (should be <5%)

## Rollback to Previous Version

```bash
# If latest deployment fails:

# 1. Render Dashboard → Deployment History
# 2. Click on previous working deployment
# 3. Click "Re-deploy"

# Or via Git:
git revert HEAD
git push origin main
```

Render will auto-deploy the previous version.

## Next Steps

1. ✅ Share dashboard link with team
2. ✅ Configure WhatsApp phones for each role
3. ✅ Scan QR codes via `/qr?role=dispatcher` endpoint
4. ✅ Test message sending via API
5. ✅ Monitor health metrics
6. ✅ Setup Telegram alerts for production

---

**Deployment Status:** ✅ Ready for Production  
**Support:** Check logs via Render Dashboard or Dashboard → Diagnostics


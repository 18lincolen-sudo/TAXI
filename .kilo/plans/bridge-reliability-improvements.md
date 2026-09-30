# Bridge Reliability Improvements

## Context
Production WhatsApp bridge in `bridge/` with MongoDB session persistence. Code is functional, but several non-security issues reduce reliability and maintainability.

## Scope
Fix all issues from the bridge audit **except** the API key strength change. Do not change `BRIDGE_API_KEY` value.

## Changes to Make

### 1. Align Node engine requirement
- `bridge/package.json` engines.node: `">=18"` → `">=20"`
- baileys 6.7.23 lockfile declares `>=20.0.0`

### 2. Add missing PORT in bridge/.env
- Append `PORT=10000` to `bridge/.env` to match `bridge/render.yaml`

### 3. Add timeouts to GAS fetch calls
- In `bridge/multi-bot.js`, wrap all `fetch(CONFIG.GAS_SCRIPT_URL, ...)` calls with `AbortController` + `setTimeout(...)` timeout (recommended: 15s)
- Calls to update: 2x `whatsappWebhook` (location + text), 1x `messageAck`
- Reject/throw on timeout and log the failure

### 4. Implement audit.log rotation
- In `bridge/multi-bot.js` inside `logAudit`
- Rotate when size exceeds ~1MB or on start of a new day
- Filename pattern: `audit.log` + `audit.YYYY-MM-DD.log` archive

### 5. CORS origin hygiene
- Identify whether `taxi-pro-il.netlify.app` is still in use
- If not, remove it from `bridge/.env` `CORS_ORIGINS` and from the in-code fallback list

## Validation
- Confirm `multi-bot.js` syntax still loads
- Confirm no new hard runtime deps are introduced
- Review only bridge/ files

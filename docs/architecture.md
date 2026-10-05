# TAXIWORK – System Architecture

> Single source of truth for how the system fits together.
> Last updated: 2026-06-07

---

## 1. High-Level Overview

TAXIWORK is a **multi-tenant taxi dispatch platform** for Israeli taxi stations. It consists of:

1. **Three front-end apps** (Admin / Driver / Passenger) built with React + Vite + TypeScript
2. **One Google Apps Script backend** (`GS/`) that talks to Google Sheets, Firebase and external services
3. **One Node.js WhatsApp bridge** (`bridge/`) hosted on **Render** for production messaging
4. **Firebase Realtime Database** for live driver locations and live order state
5. **Mobile packaging** via Capacitor (Android + iOS)

The system is designed so that **no production secret lives in the browser bundle** – all keys (Gemini, Telegram bot, WhatsApp bridge key) sit on the GAS backend or Render env.

---

## 2. Component Diagram

```mermaid
flowchart TB
    subgraph CLIENT[Client Apps – React + Vite]
        P[Passenger App<br/>passenger.html]
        D[Driver App<br/>driver.html]
        A[Admin App<br/>admin.html]
    end

    subgraph BRIDGE[Render – whatsapp-taxi-bridge]
        BE[Express + WebSocket]
        SM[Session Manager<br/>multi-bot.js]
        QR[QR Manager]
        HC[Health Check]
        MONGO[(MongoDB Atlas<br/>session state)]
    end

    subgraph BACKEND[Google Apps Script]
        GAS[doGet / doPost<br/>code.gs]
        ORD[OrderService]
        DRV[DriverService]
        PRC[PricingService]
        AUTH[AuthService]
        DASH[DashboardService]
        WA[WhatsAppService]
        TG[NotificationService<br/>Telegram]
        GEM[proxyGeminiAI]
    end

    subgraph STORAGE[Data Layer]
        SHEETS[(Google Sheets<br/>Orders, Drivers, Settings)]
        FB[(Firebase RTDB<br/>live location)]
    end

    subgraph EXT[External APIs]
        GEM_API[Google Gemini]
        MAPS[Google Maps]
        GH[GraphHopper]
        WA_API[WhatsApp via Baileys]
    end

    P -->|HTTPS POST| GAS
    D -->|HTTPS POST| GAS
    A -->|HTTPS POST| GAS

    A -->|status check| GAS
    GAS -->|proxyBridgeStatus| BE
    BE -->|health| GAS

    GAS --> ORD
    GAS --> DRV
    GAS --> PRC
    GAS --> AUTH
    GAS --> DASH

    ORD --> SHEETS
    DRV --> SHEETS
    PRC --> GH
    PRC --> MAPS
    AUTH --> SHEETS
    DASH --> SHEETS

    D -->|write location| FB
    A -->|read location| FB
    P -->|read location| FB

    ORD --> WA
    ORD --> TG
    WA -->|HTTPS| BE
    TG -->|HTTPS| GEM_API
    GAS -->|HTTPS| GEM_API

    BE --> SM
    SM --> QR
    SM --> WA_API
    SM --> MONGO
    BE --> HC
```

---

## 3. Layered Architecture

| Layer | Technology | Folder | Purpose |
|-------|-----------|--------|---------|
| **Presentation** | React 18 + Vite + Tailwind | `pages/`, `components/`, `apps/`, `entries/` | UI for Admin / Driver / Passenger |
| **API Client** | TypeScript fetch wrapper | `services/api.ts`, `services/adminApi.ts` | Auth, retry, env-driven config, Render URL defaults |
| **State / Hooks** | React Context + Custom Hooks | `hooks/`, `store/` | Auth, focus trap, per-app stores |
| **Backend (BFF + Logic)** | Google Apps Script (V8) | `GS/*.gs` | Sheets DB, business logic, proxies to AI/Bridge |
| **Bridge (Cloud Worker)** | Node.js + Express + Baileys | `bridge/server.js` + friends | WhatsApp multi-bot session manager |
| **Realtime** | Firebase RTDB | `database.rules.json` | Driver live location + online status |
| **Data (Relational)** | Google Sheets | `Schema` constants in `GS/Config.gs` | Orders, Drivers, Customers, Settings |
| **AI** | Google Gemini (via proxy) | `GS/proxyGeminiAI` action | NLP order parsing, smart driver matching, daily brief |
| **Mobile Shell** | Capacitor | `android/`, `ios/` | Wraps the web app as APK / IPA |

---

## 4. Frontend Apps & Routing

Three independent SPA entry points share most pages and components:

| App | HTML | Entry | Mount | Main Routes |
|-----|------|-------|-------|-------------|
| Passenger | `passenger.html` | `entries/passenger.tsx` | `apps/PassengerApp.tsx` | `/` (order), `/track`, `/profile` |
| Driver | `driver.html` | `entries/driver.tsx` | `apps/DriverApp.tsx` | `/pending`, `/accept-ride`, `/complete-ride` |
| Admin | `admin.html` | `entries/admin.tsx` | `apps/AdminApp.tsx` | `/dashboard`, `/orders`, `/drivers`, `/analytics`, `/publisher` |

Routes are defined in **`config/routes.ts`** and consumed by a lightweight in-house router (no `react-router` dependency).

---

## 5. Data Model

See `types.ts` for the full TypeScript definitions. The high-level entities are:

| Entity | Source of truth | Notes |
|--------|----------------|-------|
| **Order** | Google Sheets (`Orders` sheet) | 10 status states, broadcast via Telegram + WhatsApp |
| **Driver** | Google Sheets (`Drivers` sheet) | 6 status states, location mirrored to Firebase RTDB |
| **Customer** | Google Sheets (`Customers` sheet) | Created on first ride or Google login |
| **Rating** | Google Sheets (`Ratings` sheet) | Linked to orderId + driverId |
| **Settings** | Google Sheets (`Settings` sheet) | Key-value pairs, masked in API responses |
| **Driver Location** | Firebase RTDB | Mirror for real-time map; Sheets has `lastUpdate` snapshot |

### Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: customer submits
    pending --> broadcasted: admin/AI broadcasts
    broadcasted --> waiting_approval: driver claims
    waiting_approval --> assigned: admin confirms
    assigned --> confirmed: driver accepts
    confirmed --> on_route: driver departs
    on_route --> in_progress: driver at pickup
    in_progress --> completed: ride finished
    completed --> paid: payment confirmed
    pending --> cancelled
    broadcasted --> cancelled
    assigned --> cancelled
    in_progress --> cancelled
    paid --> [*]
    cancelled --> [*]
```

---

## 6. Communication Flows

### 6.1 Frontend → GAS

```
Browser → fetch(VITE_WEBAPP_URL, { action, payload, authToken })
       → GAS doPost → switch(action)
       → service.handle(payload, settings, authToken)
       → JSON response (camelCased on the way out)
```

`sendToBackend()` in `services/api.ts` handles:
- Snakecase payload conversion
- Auto-refresh of admin token on 401
- Timeout protection (45 s)
- Telegram alert on critical errors

### 6.2 Frontend → Render Bridge

The frontend **does not call Render directly** in production – it goes through GAS via the `proxyBridgeStatus` action to avoid CORS issues. The Render URL is configured in:
- `VITE_WHATSAPP_RENDER_URL` in `.env`
- `DEFAULT_RENDER_URL` constant in `services/api.ts`
- Render env (`RENDER_URL`)
- GAS Settings Sheet (`WHATSAPP_RENDER_URL`)

### 6.3 GAS → Render Bridge

GAS calls Render via `UrlFetchApp` for:
- **OTP delivery** (via `requestOTP` → `WhatsAppService.sendMessage`)
- **Order broadcast** to driver groups
- **Bridge health checks** (`proxyBridgeStatus`)

Both `WHATSAPP_BRIDGE_URL` (local) and `WHATSAPP_RENDER_URL` (cloud) are tried in order – the **first reachable one wins**.

---

## 7. Order State Machine (Detailed)

```mermaid
sequenceDiagram
    participant P as Passenger
    participant G as GAS Backend
    participant AI as Gemini (via proxy)
    participant D as Driver
    participant TG as Telegram
    participant WA as WhatsApp Bridge (Render)
    participant FB as Firebase RTDB

    P->>G: createOrder(payload)
    G->>AI: aiRecommendDriver(order, drivers)
    AI-->>G: { driverPhone, reason }
    G->>G: order.status = 'broadcasted'
    G->>TG: send to driver group
    G->>WA: send to driver WhatsApp group
    D-->>G: acceptRide(orderId, phone)
    G->>G: order.status = 'assigned'
    G->>FB: write driver location
    D->>FB: stream location updates
    P->>FB: subscribe to driver location
    D-->>G: completeOrder(orderId)
    G->>G: order.status = 'completed'
    G->>G: order.status = 'paid' (after payment)
```

---

## 8. Authentication

| Actor | Method | Where verified |
|-------|--------|----------------|
| Admin | Email + password → JWT (1h) | `AuthService.loginAdmin` in `GS/Auth.gs` |
| Driver | OTP via WhatsApp **or** Google OAuth | `AuthService.requestOTP` / `loginWithGoogle` |
| Passenger | Phone OTP **or** Google OAuth | Same as driver, type='passenger' |

**Rate limiting** is enforced on admin login (5 attempts / 5 min per `clientId`).

---

## 9. Build, Deploy & Environments

| Surface | Where it lives | How it ships |
|---------|---------------|--------------|
| Admin / Driver / Passenger web | Netlify (`netlify.toml`) | `npm run build` → Netlify auto-deploy on push to `main` |
| GAS backend | Google Apps Script | `clasp push` from `GS/` |
| WhatsApp Bridge | Render (`bridge/render.yaml`) | Push to `main` → Render auto-deploy |
| Android APK | Capacitor (`android/`) | `npx cap sync android && gradlew assembleRelease` |
| iOS build | Capacitor (`ios/`) | Xcode (manual) |

The CI/CD pipeline is in `.github/workflows/deploy.yml`.

---

## 10. Key Files Map

| File | Role |
|------|------|
| `services/api.ts` | Core fetch wrapper, Render URL defaults, auth refresh |
| `services/adminApi.ts` | All admin-side API functions (typed) |
| `services/aiService.ts` | NLP + smart-driver + executive-summary |
| `GS/code.gs` | Request router (`doGet` / `doPost`) |
| `GS/Order.gs` | Order CRUD + lifecycle |
| `GS/Auth.gs` | Auth + rate limiting |
| `GS/Pricing.gs` | Price calculation via GraphHopper |
| `GS/WhatsAppService.gs` | Bridge proxy + sendMessage |
| `bridge/server.js` | Render-hosted Express + WebSocket |
| `bridge/multi-bot.js` | Multi-role Baileys session manager |
| `firebase-config.ts` | Firebase client initialization |
| `config/routes.ts` | Frontend route table |
| `types.ts` | All TypeScript interfaces |

---

## 11. Security Boundaries

- **No production secret in client bundle** – verified by `grep -r VITE_` showing only public VITE_ vars
- **Admin JWT (1h)** – short-lived, auto-refresh on 401
- **Bridge API key** – server-side only, shared between GAS and Render; never bundle it into frontend assets
- **Firebase rules** – see `database.rules.json` (only `drivers/location` and `online` writable by auth)
- **Rate limiting** – admin login (5/5min), bridge API (300/min)
- **Startup validation** – bridge refuses to boot in production with default `dev_key`

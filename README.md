# TAXIPRO Dispatch System

This repository contains a multi-client taxi dispatch platform built with React/Vite on the frontend, Google Apps Script as the main backend, Firebase for live coordination, and a Node.js WhatsApp bridge for messaging and notifications.

The current codebase reflects a real production-style architecture with separate passenger, driver, and admin frontends, a shared backend orchestration layer, and a bridge service that persists WhatsApp session state in MongoDB.

## Architecture

```mermaid
flowchart LR
    U[Passenger / Driver / Admin users]

    subgraph FE[Frontend - Vite + React + TypeScript]
        P[Passenger App]
        D[Driver App]
        A[Admin App]
    end

    subgraph BE[Backend - Google Apps Script]
        GAS[Apps Script Web App\nBusiness logic + Sheets APIs]
        GS[(Google Sheets\nOrders, users, pricing, system config)]
        AI[Gemini AI integration]
    end

    subgraph RT[Realtime layer]
        FB[(Firebase Realtime Database\nDriver locations, trip status, sync)]
    end

    subgraph BR[Messaging / bridge]
        BRIDGE[WhatsApp / Telegram bridge\nNode.js + Baileys]
        MONGO[(MongoDB Atlas\nSession persistence)]
        WA[WhatsApp messaging]
        TG[Telegram alerts]
    end

    U --> P
    U --> D
    U --> A

    P --> GAS
    D --> GAS
    A --> GAS

    GAS --> GS
    GAS --> FB
    GAS --> AI

    P --> FB
    D --> FB
    A --> FB

    GAS --> BRIDGE
    BRIDGE --> MONGO
    BRIDGE --> WA
    BRIDGE --> TG
```

## Production deployment architecture

```mermaid
flowchart TB
    subgraph CLIENTS[Client layer]
        PASS[Passenger Web App]
        DRV[Driver Web App]
        ADM[Admin Web App]
    end

    subgraph HOST[Hosting / delivery]
        NET[Netlify / static hosting]
    end

    subgraph CORE[Business backend]
        GAS[Google Apps Script Web App]
        SHEETS[(Google Sheets)]
    end

    subgraph LIVE[Realtime + services]
        FIRE[Firebase Realtime Database]
        AI[Gemini AI API]
    end

    subgraph BRIDGE[Messaging infrastructure]
        RENDER[Render Node.js bridge]
        MONGO[(MongoDB Atlas)]
        WA[WhatsApp API]
        TG[Telegram Bot]
    end

    PASS --> NET
    DRV --> NET
    ADM --> NET

    NET --> GAS
    GAS --> SHEETS
    GAS --> FIRE
    GAS --> AI

    GAS --> RENDER
    RENDER --> MONGO
    RENDER --> WA
    RENDER --> TG

    PASS --> FIRE
    DRV --> FIRE
    ADM --> FIRE
```

## What is implemented in this repo

### 1) Frontend apps
The root project is a Vite app that serves three different HTML entry points:

- `passenger.html` / `PassengerApp.tsx`
- `driver.html` / `DriverApp.tsx`
- `admin.html` / `AdminApp.tsx`

This is controlled by `vite.config.ts`, which switches the active app based on the Vite mode:

- `npm run dev:passenger`
- `npm run dev:driver`
- `npm run dev:admin`
- `npm run build:all`

### 2) Backend orchestration
The main backend logic lives under `GS/` and is deployed as a Google Apps Script web application.

Key files include:

- `GS/code.gs`
- `GS/Auth.gs`
- `GS/Order.gs`
- `GS/Driver.gs`
- `GS/Customer.gs`
- `GS/Pricing.gs`
- `GS/NotificationService.gs`
- `GS/FirebaseService.gs`
- `GS/WhatsAppService.gs`
- `GS/SystemSetup.gs`

This layer is the operational core for:

- order creation and lifecycle
- driver/customer auth
- pricing / billing logic
- notifications
- Firebase sync
- WhatsApp integration hooks
- Google Sheets-driven system configuration

### 3) Firebase realtime layer
The frontend and backend use Firebase Realtime Database for live taxi operations such as:

- driver location updates
- trip status changes
- ride lifecycle events
- shared real-time state

Environment variables are defined in `.env.example` under `VITE_FIREBASE_*` and `VITE_GOOGLE_MAPS_API_KEY`.

### 4) Messaging bridge
The bridge is under `bridge/` and is a Node.js service using Baileys for WhatsApp messaging and persistence. It is designed to:

- run multi-role sessions (dispatcher / driver / passenger)
- serve QR-based login flows
- store session state in MongoDB
- expose REST and WebSocket endpoints
- emit Telegram alerts on critical failures

Key files:

- `bridge/multi-bot.js`
- `bridge/server.js`
- `bridge/mongo-auth-state.js`
- `bridge/diagnose.js`

## Repository layout

```text
.
├── apps/                       # app-specific React components
├── bridge/                    # WhatsApp/Telegram bridge service
├── GS/                        # Google Apps Script backend files
├── public/                    # static assets
├── src/                       # shared frontend logic / utilities
├── .env.example               # environment template
├── admin.html                 # admin entry HTML
├── driver.html                # driver entry HTML
├── passenger.html             # passenger entry HTML
├── vite.config.ts             # multi-app Vite setup
├── package.json               # frontend scripts and dependencies
├── README.md                  # project docs
├── DEPLOYMENT.md              # deployment notes
├── AUDIT_REPORT.md            # audit documentation
└── BUGREPORT_RIDE_ISSUES.md   # issue tracking / regression notes
```

## Local development

### Prerequisites

- Node.js 18+
- npm
- Firebase project
- Google Apps Script deployment
- MongoDB Atlas for the bridge
- Optional: Telegram bot credentials for alerts

### 1) Install frontend dependencies

```bash
npm install
```

### 2) Configure environment

Copy the sample env file:

```bash
cp .env.example .env
```

Fill in the required values:

- `VITE_WEBAPP_URL` — deployed Google Apps Script URL
- `VITE_FIREBASE_*` — Firebase project config
- `VITE_GOOGLE_MAPS_API_KEY` — maps / route support
- `VITE_WHATSAPP_RENDER_URL` — deployed bridge URL
- `VITE_BRIDGE_API_KEY` — shared secret between frontend, GAS, and bridge

### 3) Run individual apps

```bash
npm run dev:passenger
npm run dev:driver
npm run dev:admin
```

The default `npm run dev` also starts the app in the Vite default mode.

### 4) Run the WhatsApp bridge

From the `bridge/` folder:

```bash
cd bridge
npm install
npm run dev
```

or from the project root:

```bash
npm run bridge:multi
```

## Production flow

The system is designed around the following production pattern:

1. Users interact with the React passenger / driver / admin apps.
2. The frontend calls the Google Apps Script web app for business logic and data access.
3. Data is persisted in Google Sheets and synchronized with Firebase.
4. WhatsApp and Telegram communication runs through the Node bridge service.
5. The bridge stores WhatsApp auth sessions in MongoDB to survive restarts and reconnects.

## Scripts

```bash
npm run dev                  # default Vite front-end run
npm run dev:passenger        # passenger app
npm run dev:driver           # driver app
npm run dev:admin            # admin app
npm run build                # build passenger app
npm run build:all            # build all three apps
npm run build:passenger      # build passenger app only
npm run build:driver         # build driver app only
npm run build:admin          # build admin app only
npm run bridge:multi         # start the WhatsApp bridge
npm run audit:integration     # integration audit script
```

## Deployment notes

This repo expects a split deployment model:

- Frontend: Vite static build deployed to Netlify / similar hosting
- Backend: Google Apps Script web app deployed as a Web App
- Realtime layer: Firebase Realtime Database
- Messaging bridge: Node.js service deployed on Render or similar
- Session storage: MongoDB Atlas

## Notes

This README reflects the code currently in the repository rather than a generic product description. The implementation is intentionally modular and is organized around three user-facing frontends, one Apps Script orchestration backend, and a dedicated bridge for messaging infrastructure.

# TAXIPRO Dispatch System

This repository contains three Vite/React client apps (passenger, driver, admin), a Google Apps Script (GAS) backend, Firebase Realtime Database (RTDB) integration, and a Node.js WhatsApp bridge. The diagrams and implementation notes below are based on the current source and deployment configuration in this repository. They describe configured code paths, not proof that external services are currently deployed or healthy.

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
        GAS[Apps Script Web App\nAPI actions + business logic]
        GS[(Google Sheets\nPersistent operational records)]
        AI[Gemini API\nCalled through GAS proxy]
    end

    subgraph RT[Realtime layer]
        FB[(Firebase Realtime Database\nLive orders, drivers, locations)]
    end

    subgraph BR[Messaging / bridge]
        BRIDGE[Node.js + Baileys bridge\nWhatsApp REST endpoints]
        MONGO[(MongoDB Atlas\nWhatsApp auth state, when configured)]
        WA[WhatsApp]
    end

    U --> P
    U --> D
    U --> A

    P <--> GAS
    D <--> GAS
    A <--> GAS

    GAS --> GS
    GAS <--> FB
    FB -->|Realtime snapshots| D
    FB -->|Realtime snapshots| A
    D -->|Driver location writes| FB
    GAS -->|AI proxy requests| AI
    GAS -->|WhatsApp messages| BRIDGE
    BRIDGE --> MONGO
    BRIDGE --> WA
    GAS -->|Telegram notifications| TG[Telegram Bot API]
    BRIDGE -. optional inbound location webhook .-> GAS
```

## Production deployment architecture

```mermaid
flowchart TB
    subgraph BUILD[Frontend build outputs]
        PASS[Passenger build\nvite build --mode passenger]
        DRV[Driver build\nvite build --mode driver]
        ADM[Admin build\nvite build --mode admin]
    end

    subgraph NETLIFY[Three Netlify sites]
        NETP[Passenger site]
        NETD[Driver site]
        NETA[Admin site]
    end
    BROWSERS[Passenger / driver / admin browsers]
    GAS[Google Apps Script Web App]
    SHEETS[(Google Sheets)]
    FIRE[(Firebase Realtime Database)]
    AI[Gemini API via GAS proxy]
    RENDER[Render Node.js bridge\nbridge/render.yaml]
    MONGO[(MongoDB Atlas\nconfigured with MONGODB_URI)]
    WA[WhatsApp via Baileys]
    TG[Telegram Bot API]

    PASS --> NETP
    DRV --> NETD
    ADM --> NETA
    NETP --> BROWSERS
    NETD --> BROWSERS
    NETA --> BROWSERS
    BROWSERS -->|GAS API calls| GAS
    BROWSERS <--> FIRE
    GAS <--> SHEETS
    GAS <--> FIRE
    GAS --> AI
    GAS --> RENDER
    RENDER --> MONGO
    RENDER --> WA
    GAS --> TG
```

The checked-in `netlify.toml` runs `npm run build:netlify` and publishes `dist`. The build selects one app per Netlify site: the known `admenachem-il` site defaults to admin; the driver and passenger Netlify sites must each set `NETLIFY_APP_TARGET=driver` or `NETLIFY_APP_TARGET=passenger` in that site's build environment. Local target-specific builds remain available through `npm run build:admin`, `npm run build:driver`, and `npm run build:passenger`. External deployments and their runtime status are not verified by this diagram.

Firebase rules grant root `active_orders` reads to authenticated admins and individual order reads to the assigned driver or admin. Driver queues and passenger tracking now use GAS endpoints: available rides require an active driver's session token, and passenger status/location lookups verify the order against the supplied phone before returning a limited response. Driver clients retain direct Firebase access only for their assigned order and their own profile/location. These rules must still be deployed to Firebase for the repository changes to take effect remotely.

## Ride request and assignment flow

```mermaid
sequenceDiagram
    actor Passenger
    participant Client as Passenger / admin client
    participant GAS as Google Apps Script
    participant Sheets as Google Sheets
    participant RTDB as Firebase Realtime Database
    participant Bridge as WhatsApp bridge
    participant Telegram as Telegram Bot API
    actor Driver

    Passenger->>Client: Enter pickup, destination and ride details
    Client->>GAS: calculatePrice (optional price lookup)
    GAS-->>Client: Calculated price
    Client->>GAS: createOrder
    GAS->>GAS: Validate, price resolution, duplicate check
    GAS->>Sheets: Save order row and generate order ID
    GAS->>Bridge: Send WhatsApp notification when selected/configured
    GAS->>Telegram: Send Telegram notification when selected/configured
    GAS->>Sheets: Update order status to broadcasted or notification_failed
    GAS->>RTDB: Publish live order state
    GAS-->>Client: Return create result / order ID
    Driver->>GAS: Poll getAvailableRides with driver session
    GAS->>Sheets: Return only unassigned pending/broadcasted rides
    Driver->>GAS: acceptRideByPhone(orderId, phone)
    GAS->>Sheets: Verify driver and order availability; assign driver
    GAS->>RTDB: Publish assignment/status update
    Passenger->>GAS: Poll getOrderStatus with phone
    GAS->>Sheets: Verify phone belongs to order
    GAS->>RTDB: Read current driver location for this order, when active
    GAS-->>Passenger: Return filtered status and location
    Admin->>RTDB: Listen to active orders with admin claim
    Driver->>GAS: completeOrder after ride/payment steps
    GAS->>Sheets: Verify completion conditions; save completed status and totals
    GAS->>RTDB: Publish completed order state
```

The driver acceptance action checks that the driver is active and the ride is still eligible for assignment. Completing a ride is guarded by the backend: the order must be in an allowed active/paid status, payment must be marked complete, and the driver identity is checked against the order. Notification delivery failures can affect order status; a successful create response means the order was saved, not necessarily that every notification channel delivered.

## API and data paths verified in source

| Operation | Client/backend path | Data path |
| --- | --- | --- |
| Passenger/driver/admin API actions | Client `POST` to GAS with an `action`, payload, and auth token | GAS action handlers use Google Sheets and related services |
| New ride | `calculatePrice` / `createOrder` actions in GAS | Order row saved in Sheets; updates are published to RTDB; notification channels are attempted after saving |
| Driver ride queue | Authenticated `getAvailableRides` GAS action, polled by driver client | GAS reads only unassigned pending/broadcasted rides from Sheets |
| Passenger ride status/location | Phone-verified `getOrderStatus` GAS action, polled by passenger client | GAS returns a filtered ride projection and reads live location from RTDB when active |
| Admin live order dashboard | Firebase Realtime Database listener with admin claim | RTDB `active_orders`; GAS is the primary writer for order state |
| Driver acceptance and completion | `acceptRideByPhone` / `completeOrder` GAS actions | Backend verifies and writes authoritative order state to Sheets and publishes state updates to RTDB |
| Live driver location | Client Firebase location updates and GAS `updateDriverLocation` action are both present | RTDB `drivers` locations; permitted operations depend on Firebase auth/database rules |
| AI features | Client `proxyGeminiAI` action through GAS | GAS performs the Gemini request; no Gemini key is required in the frontend env template |
| WhatsApp messages | GAS `WhatsAppService` sends authenticated requests to bridge `/new-order` | Node bridge queues messages through Baileys; MongoDB is used for auth state when configured |
| Telegram notifications | GAS notification service calls Telegram Bot API | GAS-to-Telegram direct request; the bridge is not shown as the Telegram notification relay |

## What is implemented in this repo

### 1) Frontend apps
The root project is a Vite app that serves three different HTML entry points:

- `passenger.html` / `apps/PassengerApp.tsx`
- `driver.html` / `apps/DriverApp.tsx`
- `admin.html` / `apps/AdminApp.tsx`

This is controlled by `vite.config.ts`, which switches the active app based on the Vite mode:

- `npm run dev:passenger`
- `npm run dev:driver`
- `npm run dev:admin`
- `npm run build:all`

### 2) Backend orchestration
The backend source lives under `GS/`; `doGet` and `doPost` route requests as a Google Apps Script Web App. The repository does not establish whether a remote deployment currently exists or is active.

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
The clients use Firebase Realtime Database for admin live views, driver-owned records, notifications, and driver-location updates. GAS synchronizes authoritative order/driver data from Sheets. Passenger tracking and driver ride queues use authenticated GAS actions rather than reading a broad RTDB list. Firebase authentication and `database.rules.json` constrain access; access is not generally public. Current RTDB paths used in code include:

Passenger history links to `/ride/:orderId` now redirect to the phone-verified tracking page, rather than loading the driver-oriented ride management screen.

- `active_orders` — live order snapshots; root reads are admin-only and per-order reads are restricted to admins/assigned drivers
- `drivers` — driver data and locations
- `notifications`, `order_messages`, and `system` — additional live features

Environment variables are defined in `.env.example` under `VITE_FIREBASE_*` and `VITE_GOOGLE_MAPS_API_KEY`.

### 4) Messaging bridge
The bridge is under `bridge/` and `bridge/multi-bot.js` implements a Node.js service using Baileys for WhatsApp messaging. It:

- runs multi-role sessions (dispatcher / driver / passenger)
- serve QR-based login flows
- persists auth state in MongoDB when `MONGODB_URI`/`MONGO_URI` is configured (otherwise it uses its local session directory)
- exposes REST endpoints, including `/health`, `/status`, `/qr`, `/new-order`, and `/send-message`
- can forward inbound WhatsApp location messages to GAS when `GAS_SCRIPT_URL` is configured

Key files:

- `bridge/multi-bot.js`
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

- Node.js 20+ for the bridge (`bridge/package.json` declares `>=20`; use a runtime supported by the installed Vite version)
- npm
- Firebase project
- Google Apps Script Web App
- MongoDB Atlas for persistent bridge auth state (optional; the bridge has a local session-directory fallback)
- Telegram Bot API credentials for Telegram notifications

### 1) Install frontend dependencies

```bash
npm install
```

### 2) Configure frontend environment

Copy the sample env file:

```bash
cp .env.example .env
```

Set values needed for the environment, following the comments in `.env.example`:

- `VITE_WEBAPP_URL` — Google Apps Script Web App URL
- `VITE_FIREBASE_*` — Firebase project configuration
- `VITE_GOOGLE_MAPS_API_KEY` — maps support
- `VITE_WHATSAPP_RENDER_URL` — bridge URL used by frontend bridge-related features
- `BRIDGE_API_KEY` — server-side bridge key; configure in Render and GAS Script Properties only. Never use a `VITE_` prefix.

The Gemini API key is configured on the GAS backend, not in the frontend environment.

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

## Deployment notes

- Vite creates separate build outputs for passenger, driver, and admin modes.
- `netlify.toml` builds one target into `dist`; set `NETLIFY_APP_TARGET=driver` or `passenger` on those Netlify sites. `admenachem-il` defaults to admin.
- Missing files under `/assets/` return 404 instead of the SPA HTML; HTML/service worker assets are revalidated and Vite retries a stale dynamic import with one page reload.
- `bridge/render.yaml` defines a Render web service for `bridge/multi-bot.js`.
- MongoDB persistence requires `MONGODB_URI`; without it the bridge uses its local session directory.
- WhatsApp messages go from GAS to the bridge. GAS sends Telegram notifications directly to the Telegram Bot API.
- These configuration files do not confirm remote deployment, configured secrets, or live service availability.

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
npm run build:netlify        # build the target selected by NETLIFY_APP_TARGET
npm run bridge:multi         # start the WhatsApp bridge
npm run audit:integration    # integration audit script
```

## Notes

This README describes repository code and checked-in deployment configuration. It is not confirmation of live production deployment, working external credentials, or service availability.

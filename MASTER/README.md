# TAXIPRO MASTER

MASTER is a separate control plane. Its React console is hosted on Netlify and its Express API runs as a separate Render service. It does not replace or change the existing passenger, driver, admin, GAS, or WhatsApp Bridge flows.

## Deploy the API to Render

Create a separate Render Blueprint service using `MASTER/api/render.yaml`. Do not replace the repository-root `render.yaml`; that file belongs to the existing WhatsApp Bridge.

Configure these values in the new Render service:

- `MASTER_ADMIN_UIDS`: comma-separated Firebase Auth UIDs authorized to administer MASTER. The API refuses to start when the list is empty.
- `MASTER_ALLOWED_ORIGINS`: comma-separated exact origins for the MASTER Netlify site and, when browser integrations are enabled, the passenger, driver, and admin sites.
- `FIREBASE_PROJECT_ID` and `FIREBASE_DATABASE_URL`: the Firebase project and Realtime Database used by MASTER.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: server-only Firebase service-account JSON. Keep it in Render secrets; never put it in a frontend environment variable or commit it.
- `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID_PASSENGER`, `NETLIFY_SITE_ID_DRIVER`, `NETLIFY_SITE_ID_ADMIN`: credentials and IDs for the three Netlify sites.
- `RENDER_API_KEY` and `RENDER_SERVICE_ID_BRIDGE`: credentials and ID for the existing Bridge service.
- `RENDER_BRIDGE_URL` and `GAS_HEALTH_URL`: optional public health-check URLs.

`MASTER_ADMIN_UIDS` must be obtained from Firebase Authentication and populated by the service operator. There is intentionally no unauthenticated bootstrap endpoint.

## Deploy the console to Netlify

Create a separate Netlify site from this repository and configure its base directory as `MASTER`. Use `MASTER/netlify.toml` as the site's Netlify configuration file if Netlify does not discover the nested file automatically. The build command is `npm run build`, and the publish directory is `dist` relative to the base directory.

Set the public build variables from `MASTER/.env.example` in Netlify. The console defaults to the `/api` path, which the Netlify redirects proxy to the MASTER Render API. Set `VITE_MASTER_API_URL` only when intentionally using a different API origin/path. Firebase client configuration is public client configuration; it is not an authorization secret.

## Build and manually upload the existing sites

The existing site's Netlify configuration is at the repository root and remains separate from MASTER. For one verified build of all three sites, run `npm run build:all` from the repository root. The command creates and verifies these exact upload folders:

| Netlify site | Build target | Manual upload folder |
| --- | --- | --- |
| `taxi-pro-il` | passenger | `dist/passenger` |
| `taxipro-il` | driver | `dist/driver` |
| `admenachem-il` | admin | `dist/admin` |

The admin output also contains `driver.html` and `driver-app/`; upload the entire `dist/admin` folder so its embedded driver portal and assets remain available. Do not upload the repository's whole `dist` directory as one site's publish folder.

After uploading a folder, verify that specific live site using its matching `SITE_NAME`:

- PowerShell: `$env:SITE_NAME = 'taxi-pro-il'; npm run verify:netlify-deploy`
- PowerShell: `$env:SITE_NAME = 'taxipro-il'; npm run verify:netlify-deploy`
- PowerShell: `$env:SITE_NAME = 'admenachem-il'; npm run verify:netlify-deploy`

The verifier checks the expected app bundle, reachable assets, SPA fallback, and site-specific output such as the passenger sitemap or admin driver portal. Run it only after the upload is complete.

## Data and current limitations

MASTER stores its content registry and audit events below `masterControl/` in Firebase Realtime Database. Public content reads are available at `/api/v1/public/content/:site`; all content writes, diagnostics, audit reads, and deployment actions require a valid Firebase ID token and a UID in `MASTER_ADMIN_UIDS`.

The CORS example lists the MASTER console and the three current Netlify origins so the public read endpoint can be called from those sites. CORS is not authorization: admin routes still require a Firebase ID token and an allowlisted UID. The passenger, driver, and admin clients now have read-only integration hooks for selected existing login/home copy. The hooks preserve their existing text unless `VITE_MASTER_CONTENT_ENABLED=true` is set in that site's Netlify build environment, and network/API failures retain the built-in text.

Supported public keys are deliberately restricted:

- Passenger: `home.hero.eyebrow.{he|en|ru|fr|am}`, `home.hero.title.first.{he|en|ru|fr|am}`, `home.hero.title.second.{he|en|ru|fr|am}`, `home.hero.description.{he|en|ru|fr|am}`.
- Driver: `login.hero.eyebrow`, `login.hero.title`, `login.hero.description`.
- Admin: `login.brand.tagline`.

Only these fields are returned by the public endpoint or accepted for content writes; other keys are rejected and cannot be published to sites. Site browsers have no content-write permission. Writes remain exclusively within the Firebase-authenticated MASTER console and server-side UID allowlist. Before rolling this out, deploy the MASTER API, configure `MASTER_ALLOWED_ORIGINS`, and set the two public `VITE_MASTER_*` values for each site's build. Then run `npm run build:all`, manually upload `dist/passenger`, `dist/driver`, and `dist/admin` to their corresponding Netlify sites, and verify each upload with `npm run verify:netlify-deploy` and its matching `SITE_NAME`. Provider deployments are unavailable until the corresponding provider credentials and IDs are configured. No production deployment is performed by this repository setup.

## Local checks

Run `npm install` in `MASTER/` and `MASTER/api/` separately, then:

- `npm test` in `MASTER/api/`
- `npm run build` in `MASTER/`

The API requires Node.js 20.9 or newer.

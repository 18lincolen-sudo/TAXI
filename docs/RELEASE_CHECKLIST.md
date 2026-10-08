# Release checklist

## Build

1. Run `npm ci`.
2. Run `npm test`.
3. Run `npm run lint`.
4. Run `npm run build:all`.
5. Confirm that `npm run verify:release` passes.

The only manual Netlify upload directories are:

- `dist/passenger`
- `dist/driver`
- `dist/admin`

Do not upload the repository root or the root of `dist`.

## Deployment boundaries

- Passenger, driver, and admin are deployed as separate Netlify sites.
- `firebase.json` points only to `dist/passenger`; Firebase Hosting must not be deployed from a mixed or stale root directory.
- GAS files under `GS/` are deployed separately through the approved Apps Script process.

## Final validation

Static build checks do not prove a production ride lifecycle. Before marking the release ready, use authenticated sessions to verify a fresh order, WhatsApp broadcast, driver acceptance, status transitions, payment approval, notifications, and completion.

# Firebase Setup Guide for Taxi System

This guide outlines the steps to configure **Firebase Realtime Database** for real-time order tracking, live driver maps, and high-performance statistics.

## 1. Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add Project** and name it (e.g., `Taxi-Dispatch-System`).
3. (Optional) Disable Google Analytics if not needed.
4. Click **Create Project**.

## 2. Enable Realtime Database
1. In the left sidebar, go to **Build** > **Realtime Database**.
2. Click **Create Database**.
3. Choose a location (e.g., `europe-west1` or `us-central1`).
4. Select **Start in test mode** for initial setup (Security rules can be tightened later).
5. Click **Enable**.

## 3. Get Credentials
1. **Database URL**: Copy the URL at the top of the database screen (e.g., `https://your-project.firebaseio.com/`).
2. **Database Secret**:
    - Go to **Project Settings** (gear icon) > **Service Accounts**.
    - Click **Database Secrets** (Legacy but easiest for REST API).
    - Click **Show** next to the secret and copy it.

## 4. Configure Google Apps Script
1. In your Google Spreadsheet, go to **Extensions** > **Apps Script**.
2. Go to the **Settings** tab (Admin Panel) or use `PropertiesService`.
3. The following keys have been added to your system defaults:
    - `FIREBASE_PROJECT_ID`: `taxibot-ce8d1`
    - `FIREBASE_DB_URL`: `https://taxibot-ce8d1-default-rtdb.firebaseio.com/`
    - `FIREBASE_AUTH_SECRET`: `aewNEGx8auRm58uNwYom6e1ByqtJD8hxzqV37k41`

## 5. Security Rules (Mandatory Hardening)
Paste these rules into the **Rules** tab of your Firebase Realtime Database. 

> [!CAUTION]
> Using `.read: true` on the entire database exposes customer phone numbers and names to the internet. Use these granular rules instead:

```json
{
  "rules": {
    "active_orders": {
      // Allow reading only if the request has the project secret or via restricted frontend keys
      ".read": "auth != null", 
      ".write": "auth != null",
      // Optional: Add index for performance
      ".indexOn": ["status", "driver_id"]
    },
    "drivers": {
      // Public needs to read location for the map, but not sensitive license data
      ".read": true, 
      ".write": "auth != null"
    },
    "stats": {
      ".read": true,
      ".write": "auth != null"
    }
  }
}
```
*Note: If your dashboard is not using Firebase Auth, you must use a Custom Token or remain in restricted mode for admins only.*

## 6. Verification
1. Open the [Admin Dashboard](https://your-webapp-url).
2. Create a test order.
3. Check the Firebase Console. You should see a new entry under `active_orders`.
4. Move a driver (or simulate an update). You should see coordinates update under `drivers/{id}/location`.

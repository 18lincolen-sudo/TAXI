/**
 * Firebase Configuration for Push Notifications (FCM)
 * 
 * Instructions:
 * 1. Go to Firebase Console: https://console.firebase.google.com/
 * 2. Create a new project (or use existing)
 * 3. Add a Web App to the project
 * 4. Copy the firebaseConfig values below
 * 5. Go to Project Settings > Cloud Messaging and generate a VAPID key
 * 6. Paste the VAPID key in the vapidKey field below
 */

// Replace these values with your Firebase project configuration
const defaultProjectId = 'taxibot-ce8d1';
const defaultDatabaseURL = 'https://taxibot-ce8d1-default-rtdb.europe-west1.firebasedatabase.app';

export const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${defaultProjectId}.firebaseapp.com`,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || defaultDatabaseURL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || defaultProjectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${defaultProjectId}.firebasestorage.app`,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ''
};

// VAPID Key for Push Notifications (Cloud Messaging > Web Push certificates)
export const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';

import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, Database } from "firebase/database";
import { getAuth, signInWithCustomToken, Auth } from "firebase/auth";

let app: any;
let db: Database;
let auth: Auth;

// --- App & RTDB initialisation ---
// Keep DB and Auth separate: RTDB works without an apiKey (anonymous access),
// but getAuth() throws auth/invalid-api-key when apiKey is empty.
try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
} catch (e) {
    console.warn("⚠️ [Firebase] initializeApp failed, using fallback app:", e);
    try {
        // Named fallback so we never clash with a '[DEFAULT]' app created elsewhere
        app = getApps().find(a => a.name === 'fallback-app') ||
              initializeApp({ projectId: defaultProjectId, databaseURL: defaultDatabaseURL }, 'fallback-app');
    } catch (fe) {
        console.error("⚠️ [Firebase] Fallback initializeApp also failed:", fe);
        app = null;
    }
}

// RTDB – never assign a plain {} stub; if we can't get a real Database, keep it undefined
// and guard every consumer with isDbReady()
try {
    db = app ? getDatabase(app) : (null as unknown as Database);
} catch (e) {
    console.error("⚠️ [Firebase] getDatabase failed:", e);
    db = null as unknown as Database;
}

// Auth – allowed to fail when apiKey is absent (driver app doesn't require auth)
try {
    auth = app ? getAuth(app) : (null as unknown as Auth);
} catch (e) {
    console.warn("⚠️ [Firebase] getAuth failed (apiKey missing?). Auth disabled:", (e as any)?.message || e);
    auth = null as unknown as Auth;
}

export { app, db, auth };

/** Returns true only when the Realtime Database was initialised successfully. */
export const isDbReady = (): boolean =>
    db != null && typeof (db as any)._checkNotDeleted === 'function';

export const authenticateFirebase = async (customToken: string): Promise<boolean> => {
    try {
        await signInWithCustomToken(auth, customToken);
        console.log("Firebase Authenticated Securely via Custom Token");
        return true;
    } catch (e: any) {
        if (e?.code === 'auth/identity-toolkit-api-has-not-been-used-in-project' || 
            e?.message?.includes('identity-toolkit-api') ||
            e?.message?.includes('403')) {
            console.warn("Firebase Identity Toolkit API not enabled. Real-time features degraded; GAS backend is still functional.", 
                e?.message || e);
        } else {
            console.warn("Firebase Custom Auth Failed", e?.message || e);
        }
        return false;
    }
};

// Check if Firebase is configured
export const isFirebaseConfigured = () => {
    return !!firebaseConfig.apiKey && !!vapidKey;
};

import { signOut } from 'firebase/auth';
import { auth, authenticateFirebase, isAuthReady } from '../firebase-config';
import { sendToBackend } from './api';

let sessionPromise: Promise<boolean> | null = null;

/** Authenticate the Firebase client for RTDB rules using a GAS-issued custom token. */
export const initializeFirebaseSession = (appToken?: string): Promise<boolean> => {
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    if (!isAuthReady()) return false;
    if (auth.currentUser) return true;

    const token = appToken || localStorage.getItem('taxi_auth_token') || localStorage.getItem('taxi_driver_token');
    if (!token) return false;

    try {
      const response = await sendToBackend<{ token: string }>(
        'getFirebaseToken',
        {},
        { token }
      );
      if (!response.ok || !response.data?.token) {
        console.warn('[Firebase] Could not obtain a Firebase session token:', response.error);
        return false;
      }
      return await authenticateFirebase(response.data.token);
    } catch (error) {
      console.warn('[Firebase] Session initialization failed:', error);
      return false;
    }
  })().finally(() => {
    sessionPromise = null;
  });

  return sessionPromise;
};

export const clearFirebaseSession = async (): Promise<void> => {
  if (isAuthReady() && auth.currentUser) await signOut(auth);
};

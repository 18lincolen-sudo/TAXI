/**
 * IndexedDB Cache Service - Advanced Caching for Mobile
 * Provides 50MB+ storage vs localStorage 5MB limit
 * Uses idb-keyval pattern for simplicity
 */

const DB_NAME = 'taxi_app_cache';
const DB_VERSION = 1;
const STORE_NAME = 'cache';

interface CacheEntry<T> {
    data: T;
    timestamp: number;
    expiresAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Initialize/get IndexedDB instance
 */
const getDB = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);

        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
    });

    return dbPromise;
};

/**
 * Check if IndexedDB is supported
 */
export const isIndexedDBSupported = (): boolean => {
    return typeof indexedDB !== 'undefined';
};

/**
 * Get cached data from IndexedDB
 */
export const getFromCache = async <T>(key: string): Promise<T | null> => {
    if (!isIndexedDBSupported()) return null;

    try {
        const db = await getDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(key);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const entry = request.result as CacheEntry<T> | undefined;

                if (!entry) {
                    resolve(null);
                    return;
                }

                // Check expiration
                if (entry.expiresAt && entry.expiresAt < Date.now()) {
                    // Expired, delete and return null
                    deleteFromCache(key).catch(() => { });
                    resolve(null);
                    return;
                }

                resolve(entry.data);
            };
        });
    } catch (e) {
        console.warn('IndexedDB get error:', e);
        return null;
    }
};

/**
 * Save data to IndexedDB cache
 */
export const saveToCache = async <T>(
    key: string,
    data: T,
    ttlMs: number = 24 * 60 * 60 * 1000 // Default: 24 hours
): Promise<void> => {
    if (!isIndexedDBSupported()) return;

    try {
        const db = await getDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);

            const entry: CacheEntry<T> = {
                data,
                timestamp: Date.now(),
                expiresAt: Date.now() + ttlMs
            };

            const request = store.put(entry, key);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve();
        });
    } catch (e) {
        console.warn('IndexedDB save error:', e);
    }
};

/**
 * Delete item from cache
 */
export const deleteFromCache = async (key: string): Promise<void> => {
    if (!isIndexedDBSupported()) return;

    try {
        const db = await getDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.delete(key);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve();
        });
    } catch (e) {
        console.warn('IndexedDB delete error:', e);
    }
};

/**
 * Clear all cached data
 */
export const clearCache = async (): Promise<void> => {
    if (!isIndexedDBSupported()) return;

    try {
        const db = await getDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.clear();
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve();
        });
    } catch (e) {
        console.warn('IndexedDB clear error:', e);
    }
};

/**
 * Get cache entry with metadata (for debugging)
 */
export const getCacheEntry = async <T>(key: string): Promise<CacheEntry<T> | null> => {
    if (!isIndexedDBSupported()) return null;

    try {
        const db = await getDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(key);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result || null);
        });
    } catch (e) {
        return null;
    }
};

// Cache Keys Constants
export const CACHE_KEYS = {
    DASHBOARD_BUNDLE: 'dashboard_bundle',
    ORDERS_LIST: 'orders_list',
    DRIVERS_LIST: 'drivers_list',
    SETTINGS: 'settings',
    USER_PROFILE: 'user_profile',
    MAP_DATA: 'map_data'
} as const;

// TTL Constants (in milliseconds)
export const CACHE_TTL = {
    SHORT: 5 * 60 * 1000,      // 5 minutes
    MEDIUM: 30 * 60 * 1000,    // 30 minutes
    LONG: 24 * 60 * 60 * 1000, // 24 hours
    WEEK: 7 * 24 * 60 * 60 * 1000 // 1 week
} as const;

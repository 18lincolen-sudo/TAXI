/**
 * mongo-auth-state.js
 * ============================================================
 * Baileys AuthState adapter using MongoDB Atlas.
 *
 * Properly implements Signal.Storage interface:
 *   state.keys.get(type) / set(type, value) / delete(type)
 *   state.keys.clear() / getAll() / keys()
 *
 * Sessions/senderKeys are stored as Maps internally,
 * serialized to/from MongoDB with BufferJSON.
 */

const { BufferJSON, initAuthCreds } = require('@whiskeysockets/baileys');

function createKeyStore(initial = {}) {
    const inner = new Map();
    for (const [k, v] of Object.entries(initial)) inner.set(k, v);

    return {
        get: (type) => {
            const val = inner.get(type);
            if (!val) {
                if (type === 'sessions' || type === 'senderKeys') return new Map();
                return undefined;
            }
            if (type === 'sessions' || type === 'senderKeys') {
                return val instanceof Map ? val : new Map(val);
            }
            return val;
        },
        set: (type, value) => inner.set(type, value),
        delete: (type) => inner.delete(type),
        clear: () => inner.clear(),
        getAll: () => Object.fromEntries(inner),
        keys: () => Array.from(inner.keys())
    };
}

async function useMongoDBAuthState(collection) {
    let state = {
        creds: initAuthCreds(),
        keys: createKeyStore()
    };

    try {
        const doc = await collection.findOne({ _id: 'auth_state' });
        if (doc && doc.state) {
            const raw = typeof doc.state === 'string' ? doc.state : JSON.stringify(doc.state);
            const parsed = JSON.parse(raw, BufferJSON.reviver);

            if (parsed.creds) state.creds = parsed.creds;

            if (parsed.keys) {
                const rebuilt = {};
                for (const [type, val] of Object.entries(parsed.keys)) {
                    if (Array.isArray(val)) {
                        rebuilt[type] = new Map(val);
                    } else {
                        rebuilt[type] = val;
                    }
                }
                state.keys = createKeyStore(rebuilt);
            }
            console.log('[mongo-auth-state] Loaded existing credentials from MongoDB ✅');
        } else {
            console.log('[mongo-auth-state] No saved state found — starting fresh (QR scan required)');
        }
    } catch (err) {
        console.warn('[mongo-auth-state] Failed to load state, starting fresh:', err.message);
    }

    const saveCreds = async () => {
        try {
            const keysObj = {};
            for (const type of state.keys.keys()) {
                const val = state.keys.get(type);
                keysObj[type] = val instanceof Map ? Array.from(val.entries()) : val;
            }

            const serializable = { creds: state.creds, keys: keysObj };
            const serialized = JSON.stringify(serializable, BufferJSON.replacer);

            await collection.updateOne(
                { _id: 'auth_state' },
                { $set: { state: serialized, updatedAt: new Date() } },
                { upsert: true }
            );
            console.log('[mongo-auth-state] Credentials saved to MongoDB ✅');
        } catch (err) {
            console.error('[mongo-auth-state] ❌ Failed to save credentials:', err.message);
        }
    };

    return { state, saveCreds };
}

module.exports = { useMongoDBAuthState };

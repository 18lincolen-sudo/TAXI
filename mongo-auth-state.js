/**
 * mongo-auth-state.js
 * ============================================================
 * Baileys AuthState adapter using MongoDB Atlas for session persistence.
 *
 * Provides `useMongoDBAuthState(collection)` — drop-in replacement
 * for `useMultiFileAuthState()`.
 *
 * [FIX C01] saveCreds now captures `state` from closure instead of
 * accepting an undefined `newState` parameter. Baileys calls saveCreds()
 * with NO arguments — it mutates the shared `state` object directly via
 * the `creds` reference returned in the auth state.
 */

const { BufferJSON, initAuthCreds } = require('@whiskeysockets/baileys');

async function useMongoDBAuthState(collection) {
    // [FIX C01] state is mutable — Baileys writes to state.creds directly
    let state = {
        creds: initAuthCreds(),
        keys: {}
    };

    // Load existing auth state from MongoDB
    try {
        const doc = await collection.findOne({ _id: 'auth_state' });
        if (doc && doc.state) {
            const raw = typeof doc.state === 'string' ? doc.state : JSON.stringify(doc.state);
            // Use BufferJSON.reviver to correctly restore Buffer objects (keys/creds contain Buffers)
            state = JSON.parse(raw, BufferJSON.reviver);
            console.log('[mongo-auth-state] Loaded existing credentials from MongoDB ✅');
        } else {
            console.log('[mongo-auth-state] No saved state found — starting fresh (QR scan required)');
        }
    } catch (err) {
        console.warn('[mongo-auth-state] Failed to load state, starting fresh:', err.message);
    }

    // [FIX C01] saveCreds takes NO parameters — it reads from the shared `state` closure
    // Baileys calls this after every credential update (QR, re-pair, etc.)
    const saveCreds = async () => {
        try {
            // Use BufferJSON.replacer to correctly serialize Buffer objects inside creds/keys
            const serialized = JSON.stringify(state, BufferJSON.replacer);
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

    return {
        state,
        saveCreds
    };
}

module.exports = { useMongoDBAuthState };


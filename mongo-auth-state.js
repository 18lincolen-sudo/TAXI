/**
 * mongo-auth-state.js
 * ============================================================
 * Baileys AuthState adapter using MongoDB Atlas for session persistence.
 * 
 * Provides `useMongoDBAuthState(collection)` — drop-in replacement
 * for `useMultiFileAuthState()`.
 */

const { Buffer } = require('buffer');

async function useMongoDBAuthState(collection) {
    let state = {};
    let saveCreds;

    // Load existing auth state from MongoDB
    try {
        const doc = await collection.findOne({ _id: 'auth_state' });
        if (doc && doc.state) {
            if (typeof doc.state === 'string') {
                state = JSON.parse(doc.state);
            } else {
                state = doc.state;
            }
        }
    } catch (err) {
        console.warn('[mongo-auth-state] Failed to load state, starting fresh:', err.message);
    }

    // Persist credentials to MongoDB
    saveCreds = async (newState) => {
        try {
            await collection.updateOne(
                { _id: 'auth_state' },
                { $set: { state: JSON.parse(JSON.stringify(newState)) } },
                { upsert: true }
            );
        } catch (err) {
            console.error('[mongo-auth-state] Failed to save credentials:', err.message);
        }
    };

    return {
        state,
        saveCreds
    };
}

module.exports = { useMongoDBAuthState };

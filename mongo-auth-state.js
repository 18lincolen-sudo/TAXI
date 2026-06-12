/**
 * mongo-auth-state.js
 * ============================================================
 * Baileys AuthState adapter using MongoDB Atlas.
 *
 * FIX: stores each key type (sessions, senderKeys, pre-keys, etc.)
 * as individual MongoDB documents — exactly like the official
 * @whiskeysockets/baileys useMultiFileAuthState does on disk.
 *
 * Schema:
 *   { _id: 'creds' }                        → credentials
 *   { _id: 'keys/sessions/jid:0' }          → individual session key
 *   { _id: 'keys/senderKeys/jid:0--uuid' }  → individual sender key
 *   { _id: 'keys/pre-key/1' }               → pre key
 *   etc.
 */

const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');

/**
 * Encode a key ID into a safe MongoDB _id string.
 * Replaces characters that could cause issues in MongoDB IDs.
 */
function encodeKeyId(type, id) {
    const safeId = String(id).replace(/\//g, '__SLASH__');
    return `keys/${type}/${safeId}`;
}

function decodeKeyId(mongoId) {
    // mongoId = "keys/sessions/jid:0"
    const parts = mongoId.split('/');
    const type = parts[1];
    const id = parts.slice(2).join('/').replace(/__SLASH__/g, '/');
    return { type, id };
}

async function useMongoDBAuthState(collection) {
    // ── Load credentials ──────────────────────────────────────
    let creds;
    try {
        const doc = await collection.findOne({ _id: 'creds' });
        if (doc && doc.value) {
            const raw = typeof doc.value === 'string' ? doc.value : JSON.stringify(doc.value);
            creds = JSON.parse(raw, BufferJSON.reviver);
            console.log('[mongo-auth-state] Loaded credentials from MongoDB ✅');
        } else {
            creds = initAuthCreds();
            console.log('[mongo-auth-state] No credentials found — starting fresh (QR scan required)');
        }
    } catch (err) {
        console.warn('[mongo-auth-state] Failed to load credentials, starting fresh:', err.message);
        creds = initAuthCreds();
    }

    // ── Keys interface ────────────────────────────────────────
    const keys = {
        /**
         * get(type, ids) → { id: value, ... }
         * Baileys calls this with an array of IDs and expects a map back.
         */
        get: async (type, ids) => {
            const result = {};
            if (!ids || ids.length === 0) return result;

            const mongoIds = ids.map(id => encodeKeyId(type, id));
            try {
                const docs = await collection.find({ _id: { $in: mongoIds } }).toArray();
                for (const doc of docs) {
                    const { id } = decodeKeyId(doc._id);
                    try {
                        const raw = typeof doc.value === 'string' ? doc.value : JSON.stringify(doc.value);
                        let val = JSON.parse(raw, BufferJSON.reviver);
                        // sessions & senderKeys need special proto decoding
                        if (type === 'app-state-sync-key' && val) {
                            try {
                                val = proto.Message.AppStateSyncKeyData.fromObject(val);
                            } catch (e) {
                                console.warn(`[mongo-auth-state] Proto decode failed for ${doc._id}:`, e.message);
                            }
                        }
                        result[id] = val;
                    } catch (e) {
                        console.warn(`[mongo-auth-state] Failed to parse key ${doc._id}:`, e.message);
                    }
                }
            } catch (err) {
                console.error('[mongo-auth-state] keys.get error:', err.message);
            }
            return result;
        },

        /**
         * set(data) → void
         * data = { type: { id: value, ... }, ... }
         */
        set: async (data) => {
            const bulk = [];
            for (const [type, entries] of Object.entries(data)) {
                if (!entries) continue;
                for (const [id, value] of Object.entries(entries)) {
                    const mongoId = encodeKeyId(type, id);
                    if (value == null) {
                        bulk.push({ deleteOne: { filter: { _id: mongoId } } });
                    } else {
                        const serialized = JSON.stringify(value, BufferJSON.replacer);
                        bulk.push({
                            updateOne: {
                                filter: { _id: mongoId },
                                update: { $set: { value: serialized, updatedAt: new Date() } },
                                upsert: true
                            }
                        });
                    }
                }
            }
            if (bulk.length > 0) {
                try {
                    await collection.bulkWrite(bulk, { ordered: false });
                } catch (err) {
                    console.error('[mongo-auth-state] keys.set bulkWrite error:', err.message);
                }
            }
        }
    };

    // ── saveCreds ─────────────────────────────────────────────
    const saveCreds = async () => {
        try {
            const serialized = JSON.stringify(creds, BufferJSON.replacer);
            await collection.updateOne(
                { _id: 'creds' },
                { $set: { value: serialized, updatedAt: new Date() } },
                { upsert: true }
            );
        } catch (err) {
            console.error('[mongo-auth-state] ❌ Failed to save credentials:', err.message);
        }
    };

    return {
        state: { creds, keys },
        saveCreds
    };
}

module.exports = { useMongoDBAuthState };
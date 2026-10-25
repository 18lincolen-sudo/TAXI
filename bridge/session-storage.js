const fs = require('node:fs/promises');
const path = require('node:path');

async function clearSessionAuthState(role, sessionDir, mongoDb) {
    if (mongoDb) {
        const result = await mongoDb.collection(`auth_${role}`).deleteMany({});
        return { storage: 'mongodb', deletedCount: result.deletedCount };
    }

    await fs.rm(path.join(sessionDir, `auth_${role}`), { recursive: true, force: true });
    return { storage: 'filesystem' };
}

module.exports = { clearSessionAuthState };

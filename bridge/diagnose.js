/**
 * diagnose.js — WhatsApp Baileys Session Diagnostic Tool
 *
 * Run:  node diagnose.js [role]
 * Roles: dispatcher | driver | passenger | all (default)
 *
 * Shows:
 *   - MongoDB connection & collection state
 *   - Credential document (_id: 'creds')
 *   - Session key count
 *   - Stored phone number vs expected
 *   - Auth state consistency check
 *   - Local session files (fallback)
 *   - Baileys version
 *   - Connection test (non-destructive)
 */

require('dotenv').config();
const { BufferJSON, initAuthCreds, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { MongoClient } = require('mongodb');
const path = require('path');
const fs = require('fs');

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || '';
const ROLE = process.argv[2] || 'all';
const ROLES = ['dispatcher', 'driver', 'passenger'];
const rolesToCheck = ROLE === 'all' ? ROLES : ROLES.filter(r => r === ROLE);

const BORDER = '═'.repeat(60);
const THIN   = '─'.repeat(60);

function log(msg) { console.log(msg); }
function ok(msg)  { console.log(`  ✅ ${msg}`); }
function fail(msg){ console.log(`  ❌ ${msg}`); }
function warn(msg){ console.log(`  ⚠️  ${msg}`); }
function info(msg){ console.log(`  ℹ️  ${msg}`); }

// ──────────────────────────────────────────────────────────
async function checkMongoConnection() {
    log(`\n${BORDER}`);
    log('  📦 MONGODB CONNECTION CHECK');
    log(BORDER);

    if (!MONGO_URI) {
        warn('MONGO_URI not set — skipping MongoDB checks.');
        return null;
    }

    try {
        const client = new MongoClient(MONGO_URI);
        await client.connect();
        ok(`Connected to MongoDB\n      URI: ${MONGO_URI.replace(/\/\/.*@/, '//<redacted>@')}`);

        // Ping
        await client.db().admin().ping();
        ok('Ping successful');

        // List databases
        const dbs = await client.db().admin().listDatabases();
        const dbNames = dbs.databases.map(d => d.name).join(', ');
        info(`Databases: ${dbNames}`);

        return client;
    } catch (err) {
        fail(`Connection failed: ${err.message}`);
        return null;
    }
}

// ──────────────────────────────────────────────────────────
async function inspectRole(client, role) {
    log(`\n${THIN}`);
    log(`  🔍 ROLE: ${role.toUpperCase()}`);
    log(THIN);

    const envRole = role === 'dispatcher' ? 'ADMIN' : role.toUpperCase();
    const expectedNum = process.env[`WHATSAPP_BOT_NUMBER_${envRole}`] ||
        (role === 'dispatcher' ? process.env.WHATSAPP_BOT_NUMBER || '' : '');
    if (expectedNum) {
        info(`Expected phone prefix: ${expectedNum.replace(/^\+/, '')}`);
    } else {
        warn('No WHATSAPP_BOT_NUMBER_* env var set for this role.');
    }

    // ── If MongoDB available ──
    if (client) {
        const db = client.db();
        const collection = db.collection(`auth_${role}`);

        // Total docs
        const totalDocs = await collection.countDocuments({});
        info(`Total docs in auth_${role}: ${totalDocs}`);

        // Creds document
        const credsDoc = await collection.findOne({ _id: 'creds' });
        if (credsDoc) {
            ok('Found _id: "creds" document');

            let parsed;
            try {
                const raw = typeof credsDoc.value === 'string' ? credsDoc.value : JSON.stringify(credsDoc.value);
                parsed = JSON.parse(raw, BufferJSON.reviver);
            } catch (err) {
                fail(`Failed to parse creds value: ${err.message}`);
                parsed = null;
            }

            if (parsed) {
                const storedPhone = parsed.creds?.me?.id || 'NOT FOUND';
                info(`Stored phone (creds.me.id): ${storedPhone}`);

                if (storedPhone !== 'NOT FOUND' && expectedNum) {
                    if (storedPhone.startsWith(expectedNum.replace(/^\+/, ''))) {
                        ok(`Phone matches expected (${expectedNum})`);
                    } else {
                        fail(`PHONE MISMATCH! Expected: ${expectedNum}, Got: ${storedPhone}`);
                        info('👉 This role needs a fresh QR scan (the session belongs to a different number).');
                    }
                }

                // Check if creds are registered (Baileys requires this for reconnect)
                if (parsed.creds?.registered) {
                    ok(`creds.registered = true`);
                } else {
                    warn(`creds.registered is falsy — this usually means a full re-registration is needed.`);
                }

                // Noise key
                if (parsed.creds?.noiseKey) {
                    ok(`Noise key present`);
                } else {
                    fail(`No noise key — session is incomplete.`);
                }
            }
        } else {
            fail('No _id: "creds" document found — this role has never been authenticated or was cleared.');
            info('👉 Scan a new QR code for this role.');
        }

        // Session key count
        const sessionCount = await collection.countDocuments({ _id: { $regex: '^keys/sessions/' } });
        info(`Session key docs: ${sessionCount}`);
        if (sessionCount === 0 && credsDoc) {
            warn('Has creds but no session keys — session may be partially lost.');
        }

        // Sender key count
        const senderKeyCount = await collection.countDocuments({ _id: { $regex: '^keys/senderKeys/' } });
        info(`Sender key docs: ${senderKeyCount}`);

        // App state sync keys
        const appStateCount = await collection.countDocuments({ _id: { $regex: '^keys/app-state-sync-key/' } });
        info(`App state sync key docs: ${appStateCount}`);

        // Pre-key count
        const preKeyCount = await collection.countDocuments({ _id: { $regex: '^keys/pre-key/' } });
        info(`Pre-key docs: ${preKeyCount}`);

        // Last updated doc
        const recentDoc = await collection.findOne({}, { sort: { updatedAt: -1 } });
        if (recentDoc) {
            info(`Most recently updated doc: _id="${recentDoc._id}" at ${recentDoc.updatedAt || 'unknown'}`);
        }

        // Sample of _id patterns
        const sampleIds = await collection.find({}).limit(5).toArray();
        info(`Sample _id values: [${sampleIds.map(d => `"${d._id}"`).join(', ')}]`);

        // Check for wrong-phone session
        if (credsDoc?.value) {
            try {
                const raw = typeof credsDoc.value === 'string' ? credsDoc.value : JSON.stringify(credsDoc.value);
                const p = JSON.parse(raw, BufferJSON.reviver);
                const phone = p.creds?.me?.id;
                if (phone && expectedNum && !phone.startsWith(expectedNum.replace(/^\+/, ''))) {
                    info('⚠️  ACTION REQUIRED: Run `node diagnose.js --clear <role>` to reset this session.');
                }
            } catch (_) {}
        }
    }

    // ── Local filesystem fallback ──
    const authDir = path.join(__dirname, 'sessions', `auth_${role}`);
    if (fs.existsSync(authDir)) {
        const files = fs.readdirSync(authDir);
        info(`Local session files (${authDir}): ${files.length} files — [${files.join(', ')}]`);
    } else {
        info(`No local session directory: ${authDir}`);
    }
}

// ──────────────────────────────────────────────────────────
async function checkBaileysVersion() {
    log(`\n${BORDER}`);
    log('  📦 BAILAYS LIBRARY CHECK');
    log(BORDER);
    try {
        const { version, isLatest } = await fetchLatestBaileysVersion();
        ok(`Baileys version: ${version.join('.')}`);
        ok(`Is latest: ${isLatest}`);
    } catch (err) {
        fail(`Could not fetch Baileys version: ${err.message}`);
    }
}

// ──────────────────────────────────────────────────────────
async function checkEnv() {
    log(`\n${BORDER}`);
    log('  ⚙️  ENVIRONMENT VARIABLES CHECK');
    log(BORDER);

    const criticalVars = [
        'BRIDGE_API_KEY',
        'MONGODB_URI',
        'GAS_SCRIPT_URL',
        'TARGET_GROUP_JID',
        'RENDER_URL',
        'WHATSAPP_BOT_NUMBER_ADMIN',
        'WHATSAPP_BOT_NUMBER_DRIVER',
        'WHATSAPP_BOT_NUMBER_PASSENGER',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID',
    ];

    for (const v of criticalVars) {
        const val = process.env[v];
        if (!val) {
            warn(`${v} — NOT SET`);
        } else if (v.includes('URI') || v.includes('TOKEN') || v.includes('KEY')) {
            const masked = val.length > 12
                ? val.substring(0, 8) + '...' + val.substring(val.length - 4)
                : 'SET';
            ok(`${v} — ${masked}`);
        } else {
            ok(`${v} — ${val}`);
        }
    }
}

// ──────────────────────────────────────────────────────────
async function main() {
    const command = process.argv[2];
    const roleArg = process.argv[3];

    // Handle --clear command
    if (command === '--clear' && roleArg) {
        const role = ROLES.includes(roleArg) ? roleArg : null;
        if (!role) {
            console.log(`Usage: node diagnose.js --clear <role>`);
            console.log(`Roles: ${ROLES.join(', ')}`);
            process.exit(1);
        }
        log(`\n${BORDER}`);
        log(`  🗑️  CLEARING SESSION: ${role.toUpperCase()}`);
        log(BORDER);

        if (MONGO_URI) {
            try {
                const client = new MongoClient(MONGO_URI);
                await client.connect();
                const db = client.db();
                const collection = db.collection(`auth_${role}`);
                const result = await collection.deleteMany({});
                ok(`Deleted ${result.deletedCount} documents from auth_${role}`);
                await client.close();
            } catch (err) {
                fail(`MongoDB clear failed: ${err.message}`);
            }
        }

        const authDir = path.join(__dirname, 'sessions', `auth_${role}`);
        if (fs.existsSync(authDir)) {
            fs.rmSync(authDir, { recursive: true, force: true });
            ok(`Deleted local dir: ${authDir}`);
        }
        log('👉 Restart the bridge or run `node diagnose.js` to verify.');
        return;
    }

    // Handle --connect command (start full system)
    if (command === '--connect') {
        const role = roleArg || 'dispatcher';
        log(`\n${BORDER}`);
        log(`  🚀 STARTING BRIDGE: ${role.toUpperCase()}`);
        log(BORDER);
        log('  Starting multi-bot system...\n');
        // Require and run the actual system
        require('./multi-bot.js');
        // multi-bot.js calls runSystem() immediately,
        // so we don't need to do anything else.
        return;
    }

    // ── Standard diagnostic run ──
    log(`\n${'█'.repeat(60)}`);
    log('  🏥 TAXI BRIDGE — SESSION DIAGNOSTIC');
    log(`${'█'.repeat(60)}`);
    log(`  Time: ${new Date().toISOString()}`);
    log(`  Role filter: ${ROLE === 'all' ? 'all' : ROLE}`);

    await checkEnv();
    const mongoClient = await checkMongoConnection();
    await checkBaileysVersion();

    for (const role of rolesToCheck) {
        if (mongoClient) {
            await inspectRole(mongoClient, role);
        } else {
            log(`\n${THIN}`);
            log(`  🔍 ROLE: ${role.toUpperCase()} (local only — no MongoDB)`);
            log(THIN);
            const authDir = path.join(__dirname, 'sessions', `auth_${role}`);
            if (fs.existsSync(authDir)) {
                const files = fs.readdirSync(authDir);
                info(`Local session files (${authDir}): ${files.length} files — [${files.join(', ')}]`);
            } else {
                warn(`No local session directory: ${authDir}`);
            }
        }
    }

    // Summary
    log(`\n${BORDER}`);
    log('  📋 SUMMARY & ACTIONS');
    log(BORDER);
    log('  If a role shows "PHONE MISMATCH" or "No creds":');
    log('    → Clear:  node diagnose.js --clear <role>');
    log('    → Reconnect: node diagnose.js --connect <role>');
    log('  If Baileys shows silent decrypt errors for old messages:');
    log('    → These are harmless — suppressed in multi-bot.js filters.');
    log('  If QR never appears:');
    log('    → Check: cursor, internet, WhatsApp account not blocked, phone matches env var.');
    log('  If session is incomplete (missing keys):');
    log('    → Clear and re-scan QR:   node diagnose.js --clear <role>');
    log('    → Then start:             node multi-bot.js');
    log(BORDER + '\n');

    if (mongoClient) await mongoClient.close();
}

main().catch(err => {
    console.error('Diagnostic error:', err);
    process.exit(1);
});

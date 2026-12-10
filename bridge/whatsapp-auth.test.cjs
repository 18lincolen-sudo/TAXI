'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    SESSION_TTL_MS,
    claimVerifiedSession,
    createSession,
    deletePendingSession,
    getDirectSenderPhone,
    getOwnPhone,
    getStatus,
    normalizePhone,
    parseInboundAuthText,
    resolveWhatsAppJid,
    toWaMeNumber,
    verifyApprovalLink,
    verifyIncomingMessage
} = require('./whatsapp-auth');

function fakeCollection() {
    const documents = [];
    return {
        documents,
        async insertOne(document) {
            documents.push(document);
        },
        async deleteOne(query) {
            const index = documents.findIndex(document =>
                document.sessionIdHash === query.sessionIdHash &&
                (!query.status || document.status === query.status)
            );
            if (index >= 0) documents.splice(index, 1);
        },
        async findOne(query) {
            return documents.find(document =>
                document.sessionIdHash === query.sessionIdHash &&
                (!query.status || document.status === query.status) &&
                (!query.expiresAt || document.expiresAt > query.expiresAt.$gt)
            ) || null;
        },
        async findOneAndUpdate(query, update) {
            const document = documents.find(item =>
                (query.tokenHash ? item.tokenHash === query.tokenHash : item.sessionIdHash === query.sessionIdHash) &&
                (!query.expectedPhone || item.expectedPhone === query.expectedPhone) &&
                (!query.role || item.role === query.role) &&
                (!query.verificationMethod ||
                    (typeof query.verificationMethod === 'string'
                        ? item.verificationMethod === query.verificationMethod
                        : query.verificationMethod.$ne !== item.verificationMethod)) &&
                (!query.status || item.status === query.status) &&
                (!query.claimedAt || item.claimedAt === undefined) &&
                item.expiresAt > query.expiresAt.$gt
            );
            if (!document) return null;
            Object.assign(document, update.$set);
            return document;
        }
    };
}

test('normalizes Israeli numbers and prepares a private WhatsApp deep link', async () => {
    const collection = fakeCollection();
    const session = await createSession(collection, {
        phone: '+972 50-123-4567',
        role: 'passenger',
        whatsappNumber: '050-987-6543',
        now: 1_000
    });

    assert.equal(normalizePhone('+972 50-123-4567'), '0501234567');
    assert.match(session.sessionId, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(session.expiresAt, new Date(1_000 + SESSION_TTL_MS).toISOString());
    const link = new URL(session.waLink);
    assert.equal(link.hostname, 'wa.me');
    assert.equal(link.pathname, '/972509876543');
    assert.match(link.searchParams.get('text'), /^TAXIPRO LOGIN [A-Za-z0-9_-]{43}$/);
    assert.equal(collection.documents[0].expectedPhone, '0501234567');
    assert.equal(collection.documents[0].status, 'pending');
    assert.equal(JSON.stringify(collection.documents[0]).includes(link.searchParams.get('text').slice(14)), false);
});

test('sends driver verification through a one-time approval link', async () => {
    const collection = fakeCollection();
    const session = await createSession(collection, {
        phone: '0501234567',
        role: 'driver',
        callbackOrigin: 'https://taxipro-il.netlify.app',
        now: 5_000
    });
    const approvalUrl = new URL(session.approvalUrl);
    const params = new URLSearchParams(approvalUrl.hash.slice(approvalUrl.hash.indexOf('?') + 1));
    const token = params.get('token');

    assert.equal(approvalUrl.origin, 'https://taxipro-il.netlify.app');
    assert.equal(approvalUrl.pathname, '/driver.html');
    assert.equal(approvalUrl.hash.split('?')[0], '#/driver/verify-whatsapp');
    assert.equal(params.get('sessionId'), session.sessionId);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(collection.documents[0].verificationMethod, 'link');
    assert.equal(JSON.stringify(collection.documents[0]).includes(token), false);
    assert.equal(await verifyIncomingMessage(collection, token, '0501234567', 'driver', 5_001), false);
    assert.equal(await verifyApprovalLink(collection, session.sessionId, 'a'.repeat(43), 5_001), false);
    assert.equal(await verifyApprovalLink(collection, session.sessionId, token, 5_001), true);
    assert.equal(await verifyApprovalLink(collection, session.sessionId, token, 5_002), false);
    assert.deepEqual(await claimVerifiedSession(collection, session.sessionId, 5_003), {
        phone: '0501234567',
        role: 'driver'
    });
});

test('verifies only the matching phone and role, and exposes no identity in public status', async () => {
    const collection = fakeCollection();
    const session = await createSession(collection, {
        phone: '0501234567',
        role: 'driver',
        whatsappNumber: '972509876543',
        now: 10_000
    });
    const text = new URL(session.waLink).searchParams.get('text');
    const token = parseInboundAuthText(text);

    assert.equal(parseInboundAuthText(` ${text} `), token);
    assert.equal(parseInboundAuthText(`${text} extra`), null);
    assert.equal(await getStatus(collection, session.sessionId, 10_001), 'pending');
    assert.equal(await verifyIncomingMessage(collection, token, '0500000000', 'driver', 10_002), false);
    assert.equal(await verifyIncomingMessage(collection, token, '0501234567', 'passenger', 10_002), false);
    assert.equal(await verifyIncomingMessage(collection, token, '0501234567', 'driver', 10_002), true);
    assert.equal(await getStatus(collection, session.sessionId, 10_003), 'verified');
    assert.deepEqual(await claimVerifiedSession(collection, session.sessionId, 10_003), {
        phone: '0501234567',
        role: 'driver'
    });
    assert.equal(await claimVerifiedSession(collection, session.sessionId, 10_003), null);
});

test('rejects expired, malformed, and non-phone WhatsApp identities', async () => {
    const collection = fakeCollection();
    const session = await createSession(collection, {
        phone: '0501234567',
        role: 'passenger',
        whatsappNumber: '0509876543',
        now: 20_000
    });
    const token = parseInboundAuthText(new URL(session.waLink).searchParams.get('text'));
    const expiry = 20_000 + SESSION_TTL_MS;

    assert.equal(await getStatus(collection, 'bad-id', 20_001), 'expired');
    assert.equal(await getStatus(collection, session.sessionId, expiry), 'expired');
    assert.equal(await verifyIncomingMessage(collection, token, '0501234567', 'passenger', expiry), false);
    assert.equal(getDirectSenderPhone({ remoteJid: '12345@lid' }), '');
    assert.equal(getOwnPhone({ user: { id: '12345@lid' } }, ''), '');
    assert.equal(getOwnPhone({ user: { id: '972509876543@s.whatsapp.net' } }, '0501234567'), '');
    assert.equal(toWaMeNumber('not-a-phone'), '');
    await assert.rejects(() => createSession(collection, {
        phone: '0501234567',
        role: 'admin',
        whatsappNumber: '0509876543'
    }), /Invalid login role/);
    await deletePendingSession(collection, session.sessionId);
    assert.equal(collection.documents.length, 0);
});

test('resolves a registered WhatsApp recipient and rejects unknown numbers', async () => {
    let queriedNumber = '';
    const sock = {
        async onWhatsApp(number) {
            queriedNumber = number;
            return [{ exists: true, jid: '972501234567@s.whatsapp.net' }];
        }
    };

    assert.equal(await resolveWhatsAppJid(sock, '+972 50-123-4567'), '972501234567@s.whatsapp.net');
    assert.equal(queriedNumber, '972501234567');
    assert.equal(await resolveWhatsAppJid({ onWhatsApp: async () => [] }, '0501234567'), '');
    assert.equal(await resolveWhatsAppJid(sock, 'not-a-phone'), '');
    await assert.rejects(() => resolveWhatsAppJid({}, '0501234567'), /lookup is unavailable/);
});

test('uses the recipient LID when both sides have a linked-device LID identity', async () => {
    const sock = {
        user: { lid: '123456789012345:5@lid' },
        async onWhatsApp() {
            return [{
                exists: true,
                jid: '972501234567@s.whatsapp.net',
                lid: '987654321098765@lid'
            }];
        }
    };

    assert.equal(await resolveWhatsAppJid(sock, '0501234567'), '987654321098765@lid');
});

test('keeps the phone-number JID when the linked account has no LID mapping', async () => {
    const sock = {
        user: { id: '972509876543:5@s.whatsapp.net' },
        async onWhatsApp() {
            return [{
                exists: true,
                jid: '972501234567@s.whatsapp.net',
                lid: '987654321098765@lid'
            }];
        }
    };

    assert.equal(await resolveWhatsAppJid(sock, '0501234567'), '972501234567@s.whatsapp.net');
});

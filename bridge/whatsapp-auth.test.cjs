'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    SESSION_TTL_MS,
    claimVerifiedSession,
    createOtpSession,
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
    const matchesQuery = (document, query) => Object.entries(query).every(([key, value]) => {
        if (key === 'expiresAt' && value?.$gt) return document.expiresAt > value.$gt;
        if (key === 'verificationMethod' && value && typeof value === 'object' && '$ne' in value) {
            return document.verificationMethod !== value.$ne;
        }
        if (key === 'attempts' && value && typeof value === 'object' && '$lt' in value) {
            return document.attempts < value.$lt;
        }
        if (value && typeof value === 'object' && '$exists' in value) {
            return (document[key] !== undefined) === value.$exists;
        }
        return document[key] === value;
    });
    return {
        documents,
        async insertOne(document) {
            document._id ||= `session-${documents.length + 1}`;
            documents.push(document);
        },
        async deleteMany(query) {
            const existing = documents.length;
            for (let index = documents.length - 1; index >= 0; index--) {
                if (matchesQuery(documents[index], query)) documents.splice(index, 1);
            }
            return { deletedCount: existing - documents.length };
        },
        async deleteOne(query) {
            const index = documents.findIndex(document =>
                document.sessionIdHash === query.sessionIdHash &&
                (!query.status || document.status === query.status)
            );
            if (index >= 0) documents.splice(index, 1);
        },
        async findOne(query) {
            return documents.find(document => matchesQuery(document, query)) || null;
        },
        find(query) {
            return {
                toArray: async () => documents.filter(document => matchesQuery(document, query))
            };
        },
        async findOneAndUpdate(query, update) {
            const document = documents.find(item => matchesQuery(item, query));
            if (!document) return null;
            Object.assign(document, update.$set);
            return document;
        }
    };
}

test('creates a short-lived numeric OTP without storing the code in plaintext', async () => {
    const collection = fakeCollection();
    const session = await createOtpSession(collection, {
        phone: '+972 50-123-4567',
        role: 'passenger',
        whatsappNumber: '050-987-6543',
        secret: 'a-test-secret-long-enough-for-hmac',
        now: 1_000
    });
    const link = new URL(session.waLink);
    const code = parseInboundAuthText(link.searchParams.get('text'));

    assert.match(code, /^\d{6}$/);
    assert.equal(link.hostname, 'wa.me');
    assert.equal(link.pathname, '/972509876543');
    assert.equal(session.expiresAt, new Date(1_000 + SESSION_TTL_MS).toISOString());
    assert.equal(collection.documents[0].expectedPhone, '0501234567');
    assert.equal(collection.documents[0].role, 'passenger');
    assert.equal(collection.documents[0].status, 'pending');
    assert.notEqual(collection.documents[0].otpHash, code);
    assert.equal(JSON.stringify(collection.documents[0]).includes(code), false);
});

test('verifies a numeric OTP only for the matching phone and role, once', async () => {
    const collection = fakeCollection();
    const secret = 'a-test-secret-long-enough-for-hmac';
    const session = await createOtpSession(collection, {
        phone: '0501234567',
        role: 'driver',
        whatsappNumber: '0509876543',
        secret,
        now: 10_000
    });
    const code = parseInboundAuthText(new URL(session.waLink).searchParams.get('text'));

    assert.equal(parseInboundAuthText(code), code);
    assert.equal(parseInboundAuthText(`TAXIPRO OTP ${code}`), code);
    assert.equal(parseInboundAuthText('12345'), null);
    assert.equal(parseInboundAuthText(`${code} extra`), null);
    assert.equal(await getStatus(collection, session.sessionId, 10_001), 'pending');
    assert.equal(await verifyIncomingMessage(collection, code, '0500000000', 'driver', 10_002, secret), false);
    assert.equal(await verifyIncomingMessage(collection, code, '0501234567', 'passenger', 10_002, secret), false);
    assert.equal(await verifyIncomingMessage(collection, code, '0501234567', 'driver', 10_002, secret), true);
    assert.equal(await getStatus(collection, session.sessionId, 10_003), 'verified');
    assert.equal(await verifyIncomingMessage(collection, code, '0501234567', 'driver', 10_004, secret), false);
    assert.deepEqual(await claimVerifiedSession(collection, session.sessionId, 10_005), {
        phone: '0501234567',
        role: 'driver'
    });
    assert.equal(await claimVerifiedSession(collection, session.sessionId, 10_006), null);
});

test('expires a numeric OTP after five incorrect submissions', async () => {
    const collection = fakeCollection();
    const secret = 'a-test-secret-long-enough-for-hmac';
    const session = await createOtpSession(collection, {
        phone: '0501234567',
        role: 'passenger',
        whatsappNumber: '0509876543',
        secret,
        now: 20_000
    });
    const code = parseInboundAuthText(new URL(session.waLink).searchParams.get('text'));
    const wrongCode = code === '000000' ? '000001' : '000000';

    for (let attempt = 0; attempt < 5; attempt++) {
        assert.equal(await verifyIncomingMessage(collection, wrongCode, '0501234567', 'passenger', 20_001 + attempt, secret), false);
    }

    assert.equal(collection.documents[0].attempts, 5);
    assert.equal(await getStatus(collection, session.sessionId, 20_010), 'expired');
    assert.equal(await verifyIncomingMessage(collection, code, '0501234567', 'passenger', 20_011, secret), false);
});

test('expires OTPs at the session deadline and replaces older pending codes', async () => {
    const collection = fakeCollection();
    const secret = 'a-test-secret-long-enough-for-hmac';
    const first = await createOtpSession(collection, {
        phone: '0501234567',
        role: 'passenger',
        whatsappNumber: '0509876543',
        secret,
        now: 30_000
    });
    const firstCode = parseInboundAuthText(new URL(first.waLink).searchParams.get('text'));
    const second = await createOtpSession(collection, {
        phone: '0501234567',
        role: 'passenger',
        whatsappNumber: '0509876543',
        secret,
        now: 31_000
    });

    assert.equal(await getStatus(collection, first.sessionId, 31_001), 'expired');
    assert.equal(await verifyIncomingMessage(collection, firstCode, '0501234567', 'passenger', 31_001, secret), false);
    const secondCode = parseInboundAuthText(new URL(second.waLink).searchParams.get('text'));
    assert.equal(
        await verifyIncomingMessage(collection, secondCode, '0501234567', 'passenger', 31_000 + SESSION_TTL_MS, secret),
        false
    );
    assert.equal(await getStatus(collection, second.sessionId, 31_000 + SESSION_TTL_MS), 'expired');
});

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

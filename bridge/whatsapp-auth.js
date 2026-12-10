'use strict';

const crypto = require('node:crypto');

const SESSION_TTL_MS = 5 * 60 * 1000;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function normalizePhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('972') && (digits.length === 11 || digits.length === 12)) return `0${digits.slice(3)}`;
    if (digits.length === 9 && digits.startsWith('5')) return `0${digits}`;
    if (/^05\d{8}$/.test(digits) || /^0[23489]\d{7}$/.test(digits)) return digits;
    if (/^[1-9]\d{9,14}$/.test(digits)) return digits;
    return '';
}

function toWaMeNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (/^05\d{8}$/.test(digits)) return `972${digits.slice(1)}`;
    if (/^0[23489]\d{7}$/.test(digits)) return `972${digits.slice(1)}`;
    if (/^972\d{8,9}$/.test(digits)) return digits;
    return /^[1-9]\d{9,14}$/.test(digits) ? digits : '';
}

async function resolveWhatsAppJid(sock, phone) {
    const number = toWaMeNumber(phone);
    if (!number) return '';
    if (typeof sock?.onWhatsApp !== 'function') {
        throw new Error('WhatsApp recipient lookup is unavailable');
    }

    const matches = await sock.onWhatsApp(number);
    const recipient = Array.isArray(matches)
        ? matches.find(match => match?.exists === true && typeof match.jid === 'string' && match.jid)
        : null;
    if (!recipient) return '';

    // Baileys 6.7 returns both the phone-number JID and (when available) the
    // recipient's LID. Prefer the LID only when this linked account also has
    // its own LID; relayMessage uses that identity to build self-device
    // sessions for LID-addressed direct messages.
    const recipientLid = typeof recipient.lid === 'string' && /^\d+(?::\d+)?@lid$/.test(recipient.lid)
        ? recipient.lid
        : '';
    const ownLid = typeof sock?.user?.lid === 'string' && /^\d+(?::\d+)?@lid$/.test(sock.user.lid)
        ? sock.user.lid
        : '';
    if (recipientLid && ownLid) return recipientLid;

    return /^\d+(?::\d+)?@s\.whatsapp\.net$/.test(recipient.jid) ? recipient.jid : '';
}

function getOwnPhone(sock, configuredNumber) {
    const configured = toWaMeNumber(configuredNumber);
    const ownJid = String(sock?.user?.id || '');
    const connected = ownJid.endsWith('@s.whatsapp.net')
        ? toWaMeNumber(ownJid.split('@')[0].split(':')[0])
        : '';
    if (configured && connected && configured !== connected) return '';
    return configured || connected;
}

async function ensureIndexes(collection) {
    await collection.createIndexes([
        { key: { sessionIdHash: 1 }, unique: true },
        { key: { tokenHash: 1 }, unique: true },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0 }
    ]);
}

async function createSession(collection, { phone, role, whatsappNumber, callbackOrigin, now = Date.now() }) {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new Error('Invalid phone number');
    if (!['driver', 'passenger'].includes(role)) throw new Error('Invalid login role');

    const usesApprovalLink = role === 'driver' && typeof callbackOrigin === 'string';
    const senderNumber = usesApprovalLink ? '' : toWaMeNumber(whatsappNumber);
    if (!usesApprovalLink && !senderNumber) throw new Error('WhatsApp account number is unavailable');

    const sessionId = crypto.randomBytes(32).toString('base64url');
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(now + SESSION_TTL_MS);
    await collection.insertOne({
        sessionIdHash: crypto.createHash('sha256').update(sessionId).digest('hex'),
        tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        expectedPhone: normalizedPhone,
        role,
        verificationMethod: usesApprovalLink ? 'link' : 'message',
        status: 'pending',
        createdAt: new Date(now),
        expiresAt
    });

    if (usesApprovalLink) {
        const approvalUrl = new URL('/driver.html', callbackOrigin);
        approvalUrl.hash = `/driver/verify-whatsapp?sessionId=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(token)}`;
        return {
            sessionId,
            expiresAt: expiresAt.toISOString(),
            approvalUrl: approvalUrl.toString()
        };
    }

    const text = `TAXIPRO LOGIN ${token}`;
    return {
        sessionId,
        expiresAt: expiresAt.toISOString(),
        waLink: `https://wa.me/${senderNumber}?text=${encodeURIComponent(text)}`
    };
}

async function getStatus(collection, sessionId, now = Date.now()) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return 'expired';
    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    const session = await collection.findOne({ sessionIdHash, expiresAt: { $gt: new Date(now) } });
    return session?.status === 'verified' ? 'verified' : session ? 'pending' : 'expired';
}

async function verifyIncomingMessage(collection, token, senderPhone, role, now = Date.now()) {
    if (typeof token !== 'string' || !SESSION_ID_PATTERN.test(token)) return false;
    const normalizedSender = normalizePhone(senderPhone);
    if (!normalizedSender || !['driver', 'passenger'].includes(role)) return false;

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await collection.findOneAndUpdate({
        tokenHash,
        expectedPhone: normalizedSender,
        role,
        verificationMethod: { $ne: 'link' },
        status: 'pending',
        expiresAt: { $gt: new Date(now) }
    }, { $set: { status: 'verified', verifiedAt: new Date(now) } });
    return !!session;
}

async function verifyApprovalLink(collection, sessionId, token, now = Date.now()) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return false;
    if (typeof token !== 'string' || !SESSION_ID_PATTERN.test(token)) return false;

    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await collection.findOneAndUpdate({
        sessionIdHash,
        tokenHash,
        role: 'driver',
        verificationMethod: 'link',
        status: 'pending',
        expiresAt: { $gt: new Date(now) }
    }, { $set: { status: 'verified', verifiedAt: new Date(now) } });
    return !!session;
}

async function deletePendingSession(collection, sessionId) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return;
    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    await collection.deleteOne({ sessionIdHash, status: 'pending' });
}

async function claimVerifiedSession(collection, sessionId, now = Date.now()) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return null;
    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    const session = await collection.findOneAndUpdate({
        sessionIdHash,
        status: 'verified',
        claimedAt: { $exists: false },
        expiresAt: { $gt: new Date(now) }
    }, {
        $set: { claimedAt: new Date(now) }
    }, {
        projection: { expectedPhone: 1, role: 1, _id: 0 },
        returnDocument: 'after'
    });
    return session ? { phone: session.expectedPhone, role: session.role } : null;
}

function parseInboundAuthText(text) {
    if (typeof text !== 'string') return null;
    const match = /^TAXIPRO LOGIN ([A-Za-z0-9_-]{43})$/.exec(text.trim());
    return match ? match[1] : null;
}

function getDirectSenderPhone(messageKey) {
    const candidates = [messageKey?.remoteJidAlt, messageKey?.remoteJid];
    for (const jid of candidates) {
        if (typeof jid !== 'string' || !jid.endsWith('@s.whatsapp.net')) continue;
        const phone = normalizePhone(jid.slice(0, jid.indexOf('@')).split(':')[0]);
        if (phone) return phone;
    }
    return '';
}

module.exports = {
    SESSION_TTL_MS,
    SESSION_ID_PATTERN,
    claimVerifiedSession,
    createSession,
    deletePendingSession,
    ensureIndexes,
    getDirectSenderPhone,
    getOwnPhone,
    getStatus,
    normalizePhone,
    parseInboundAuthText,
    resolveWhatsAppJid,
    toWaMeNumber,
    verifyApprovalLink,
    verifyIncomingMessage
};

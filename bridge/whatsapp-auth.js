'use strict';

const crypto = require('node:crypto');

const SESSION_TTL_MS = 5 * 60 * 1000;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CLAIM_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const OTP_PATTERN = /^\d{8}$/;
const OTP_MAX_ATTEMPTS = 5;

function hashOtp(secret, salt, phone, role, otp) {
    return crypto.createHmac('sha256', secret)
        .update(`${salt}:${phone}:${role}:${otp}`)
        .digest('hex');
}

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
    const tokenHashFilter = { tokenHash: { $type: 'string' } };
    const indexes = await collection.indexes();
    const tokenHashIndex = indexes.find(index => index.key?.tokenHash === 1);
    const existingTokenHashFilter = tokenHashIndex?.partialFilterExpression;
    const tokenHashIndexFiltersStrings = existingTokenHashFilter &&
        Object.keys(existingTokenHashFilter).length === 1 &&
        Object.keys(existingTokenHashFilter.tokenHash || {}).length === 1 &&
        ['string', 2].includes(existingTokenHashFilter.tokenHash.$type);
    if (
        tokenHashIndex &&
        (
            tokenHashIndex.unique !== true ||
            !tokenHashIndexFiltersStrings
        )
    ) {
        await collection.dropIndex(tokenHashIndex.name);
    }

    await collection.createIndexes([
        { key: { sessionIdHash: 1 }, unique: true },
        { key: { tokenHash: 1 }, unique: true, partialFilterExpression: tokenHashFilter },
        {
            key: { expectedPhone: 1, role: 1 },
            unique: true,
            partialFilterExpression: { status: 'pending', verificationMethod: 'otp' }
        },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0 }
    ]);
}

async function createOtpSession(collection, { phone, role, secret, now = Date.now() }) {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new Error('Invalid phone number');
    if (!['driver', 'passenger'].includes(role)) throw new Error('Invalid login role');
    if (typeof secret !== 'string' || secret.length < 16) throw new Error('WhatsApp OTP secret is unavailable');

    await collection.deleteMany({
        expectedPhone: normalizedPhone,
        role,
        verificationMethod: 'otp',
        status: 'pending'
    });

    const sessionId = crypto.randomBytes(32).toString('base64url');
    const otp = crypto.randomInt(0, 100_000_000).toString().padStart(8, '0');
    const otpSalt = crypto.randomBytes(16).toString('base64url');
    const expiresAt = new Date(now + SESSION_TTL_MS);
    await collection.insertOne({
        sessionIdHash: crypto.createHash('sha256').update(sessionId).digest('hex'),
        otpHash: hashOtp(secret, otpSalt, normalizedPhone, role, otp),
        otpSalt,
        expectedPhone: normalizedPhone,
        role,
        verificationMethod: 'otp',
        status: 'pending',
        attempts: 0,
        createdAt: new Date(now),
        expiresAt
    });

    return {
        sessionId,
        otp,
        expiresAt: expiresAt.toISOString(),
    };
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
    if (!session) return 'expired';
    return session.status === 'verified' ? 'verified' : session.status === 'pending' ? 'pending' : 'expired';
}

async function verifyIncomingOtp(collection, otp, senderPhone, role, secret, now) {
    if (!OTP_PATTERN.test(otp) || typeof secret !== 'string' || secret.length < 16) return false;
    const normalizedSender = normalizePhone(senderPhone);
    if (!normalizedSender || !['driver', 'passenger'].includes(role)) return false;

    const expiresAt = new Date(now);
    const sessions = await collection.find({
        expectedPhone: normalizedSender,
        role,
        verificationMethod: 'otp',
        status: 'pending',
        expiresAt: { $gt: expiresAt }
    }).toArray();

    for (const session of sessions) {
        const candidateHash = hashOtp(secret, session.otpSalt, normalizedSender, role, otp);
        const storedHash = String(session.otpHash || '');
        if (!/^[a-f\d]{64}$/i.test(storedHash)) continue;
        const matches = crypto.timingSafeEqual(
            Buffer.from(candidateHash, 'hex'),
            Buffer.from(storedHash, 'hex')
        );
        if (!matches) continue;

        const verified = await collection.findOneAndUpdate({
            _id: session._id,
            otpHash: storedHash,
            expectedPhone: normalizedSender,
            role,
            verificationMethod: 'otp',
            status: 'pending',
            attempts: { $lt: OTP_MAX_ATTEMPTS },
            expiresAt: { $gt: expiresAt }
        }, { $set: { status: 'verified', verifiedAt: expiresAt } });
        return !!verified;
    }

    for (const session of sessions) {
        const attempts = Number(session.attempts) || 0;
        if (attempts >= OTP_MAX_ATTEMPTS) continue;
        const nextAttempts = attempts + 1;
        const update = {
            attempts: nextAttempts,
            lastAttemptAt: expiresAt
        };
        if (nextAttempts >= OTP_MAX_ATTEMPTS) update.status = 'expired';
        await collection.findOneAndUpdate({
            _id: session._id,
            verificationMethod: 'otp',
            status: 'pending',
            attempts,
            expiresAt: { $gt: expiresAt }
        }, { $set: update });
    }
    return false;
}

async function verifyOtpCode(collection, sessionId, otp, secret, now = Date.now()) {
    if (
        typeof sessionId !== 'string' ||
        !SESSION_ID_PATTERN.test(sessionId) ||
        !OTP_PATTERN.test(otp) ||
        typeof secret !== 'string' ||
        secret.length < 16
    ) return false;

    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    const expiresAt = new Date(now);
    const session = await collection.findOne({
        sessionIdHash,
        verificationMethod: 'otp',
        expiresAt: { $gt: expiresAt }
    });
    if (!session || !['pending', 'verified'].includes(session.status)) return false;

    const candidateHash = hashOtp(secret, session.otpSalt, session.expectedPhone, session.role, otp);
    const storedHash = String(session.otpHash || '');
    if (!/^[a-f\d]{64}$/i.test(storedHash)) return false;
    const matches = crypto.timingSafeEqual(
        Buffer.from(candidateHash, 'hex'),
        Buffer.from(storedHash, 'hex')
    );

    if (session.status === 'verified') return matches;

    const query = {
        _id: session._id,
        sessionIdHash,
        verificationMethod: 'otp',
        status: 'pending',
        expiresAt: { $gt: expiresAt }
    };

    if (matches) {
        const verified = await collection.findOneAndUpdate({
            ...query,
            attempts: { $lt: OTP_MAX_ATTEMPTS }
        }, {
            $set: { status: 'verified', verifiedAt: expiresAt }
        });
        return !!verified;
    }

    const failedAttempt = await collection.findOneAndUpdate({
        ...query,
        attempts: { $lt: OTP_MAX_ATTEMPTS }
    }, {
        $inc: { attempts: 1 },
        $set: { lastAttemptAt: expiresAt }
    }, { returnDocument: 'after' });
    if (failedAttempt && Number(failedAttempt.attempts) >= OTP_MAX_ATTEMPTS) {
        await collection.updateOne({
            ...query,
            attempts: { $gte: OTP_MAX_ATTEMPTS }
        }, { $set: { status: 'expired' } });
    }
    return false;
}

async function verifyIncomingMessage(collection, token, senderPhone, role, now = Date.now(), secret = '') {
    if (typeof token !== 'string') return false;
    if (OTP_PATTERN.test(token)) {
        return verifyIncomingOtp(collection, token, senderPhone, role, secret, now);
    }
    if (!SESSION_ID_PATTERN.test(token)) return false;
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

async function claimVerifiedSession(collection, sessionId, options = {}) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return null;
    if (Number.isFinite(options)) options = { now: options };
    const {
        claimId = `legacy:${sessionId}`,
        expectedRole,
        expectedPhone,
        now = Date.now()
    } = options || {};
    if (typeof claimId !== 'string' || !CLAIM_ID_PATTERN.test(claimId)) return null;
    if (expectedRole && !['driver', 'passenger'].includes(expectedRole)) return null;
    const normalizedPhone = expectedPhone ? normalizePhone(expectedPhone) : '';
    if (expectedPhone && !normalizedPhone) return null;

    const sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
    const claimIdHash = crypto.createHash('sha256').update(claimId).digest('hex');
    const query = {
        sessionIdHash,
        status: 'verified',
        expiresAt: { $gt: new Date(now) }
    };
    if (expectedRole) query.role = expectedRole;
    if (normalizedPhone) query.expectedPhone = normalizedPhone;

    const session = await collection.findOneAndUpdate({
        ...query,
        $or: [
            { claimIdHash: { $exists: false } },
            { claimIdHash }
        ]
    }, {
        $set: { claimIdHash, claimedAt: new Date(now) }
    }, {
        projection: { expectedPhone: 1, role: 1, _id: 0 },
        returnDocument: 'after'
    });
    if (session) return { phone: session.expectedPhone, role: session.role };

    // A retry may arrive after the first claim committed but its response was
    // lost. Return the identity only to the same server-side operation.
    const replay = await collection.findOne({
        ...query,
        claimIdHash
    });
    return replay ? { phone: replay.expectedPhone, role: replay.role } : null;
}

function parseInboundAuthText(text) {
    if (typeof text !== 'string') return null;
    const normalizedText = text.trim().replace(/\s+/g, ' ');
    const match = /^(?:TAXIPRO\s+(?:LOGIN|OTP)\s+)?([A-Za-z0-9_-]{43}|\d{8})$/i.exec(normalizedText);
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
    CLAIM_ID_PATTERN,
    OTP_MAX_ATTEMPTS,
    claimVerifiedSession,
    createOtpSession,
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
    verifyOtpCode,
    verifyIncomingMessage
};

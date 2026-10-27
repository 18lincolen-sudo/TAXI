const assert = require('node:assert/strict');
const test = require('node:test');
const {
    BUTTON_TEXT,
    createRatingLinkFallback,
    prepareQueuedMessage,
    sendQueuedMessage,
    validateUrlButtonMessage
} = require('./rating-url-button');

const validMessage = {
    messageType: 'url_button',
    text: 'הנסיעה הסתיימה. נשמח לשמוע ממך חוות דעת על הנסיעה:',
    buttonText: BUTTON_TEXT,
    url: 'https://taxi-pro-il.netlify.app/rate-ride?orderId=TAXI-1022&token=unique-token',
    footer: 'תודה שבחרת בנו'
};

test('validates canonical HTTPS rating links and preserves encoded values', () => {
    const message = {
        ...validMessage,
        url: 'https://taxi-pro-il.netlify.app/rate-ride?orderId=TAXI%2F1022&token=a%2Bb%3D'
    };
    const result = validateUrlButtonMessage(message);
    assert.equal(result.valid, true);
    assert.equal(result.message.url, message.url);
});

test('rejects unsafe or malformed rating links', () => {
    for (const url of [
        'http://taxi-pro-il.netlify.app/rate-ride?orderId=1&token=t',
        'https://attacker.example/rate-ride?orderId=1&token=t',
        'https://taxi-pro-il.netlify.app.evil.example/rate-ride?orderId=1&token=t',
        'https://taxi-pro-il.netlify.app/rate-ride?orderId=1',
        'https://taxi-pro-il.netlify.app/rate-ride?orderId=1&orderId=2&token=t',
        'https://taxi-pro-il.netlify.app/other?orderId=1&token=t'
    ]) {
        assert.equal(validateUrlButtonMessage({ ...validMessage, url }).valid, false, url);
    }
});

test('fallback preserves the rating link as plain text', () => {
    assert.equal(createRatingLinkFallback(validMessage), `${validMessage.text}\n${validMessage.url}`);
});

test('preserves legacy text and uses text fallback until the feature is enabled', () => {
    assert.deepEqual(
        prepareQueuedMessage({ text: 'existing text message' }, false, 4096),
        { valid: true, message: 'existing text message' }
    );
    assert.deepEqual(
        prepareQueuedMessage(validMessage, false, 4096),
        { valid: true, message: `${validMessage.text}\n${validMessage.url}` }
    );
    assert.deepEqual(
        prepareQueuedMessage(validMessage, true, 4096),
        { valid: true, message: { ...validMessage } }
    );
});

test('rejects invalid URLs before a message can enter the queue', () => {
    assert.equal(
        prepareQueuedMessage({ ...validMessage, url: 'https://attacker.example/' }, true, 4096).valid,
        false
    );
});

test('sends an interactive cta_url through the queue sender', async () => {
    const relayCalls = [];
    const socket = {
        user: { id: '10000000000:1@s.whatsapp.net' },
        relayMessage: async (jid, message, options) => relayCalls.push({ jid, message, options })
    };

    const sent = await sendQueuedMessage(socket, '972500000000@s.whatsapp.net', {
        ...validMessage,
        messageId: 'stable-rating-message-id'
    });

    assert.equal(relayCalls.length, 1);
    assert.equal(relayCalls[0].options.messageId, 'stable-rating-message-id');
    const sentContent = relayCalls[0].message.documentWithCaptionMessage.message;
    assert.equal(sentContent.interactiveMessage.nativeFlowMessage.buttons[0].name, 'cta_url');
    const buttonParams = JSON.parse(sentContent.interactiveMessage.nativeFlowMessage.buttons[0].buttonParamsJson);
    assert.equal(buttonParams.display_text, BUTTON_TEXT);
    assert.equal(buttonParams.url, validMessage.url);
    assert.deepEqual(relayCalls[0].options.additionalNodes.map(node => node.tag), ['biz', 'bot']);
    assert.equal(sent.key.id, 'stable-rating-message-id');
});

test('sends legacy string messages through the unchanged text path', async () => {
    const calls = [];
    const socket = {
        sendMessage: async (jid, payload) => {
            calls.push({ jid, payload });
            return { key: { id: 'text-message-id' } };
        }
    };

    await sendQueuedMessage(socket, '972500000000@s.whatsapp.net', 'existing text message');
    assert.deepEqual(calls, [{
        jid: '972500000000@s.whatsapp.net',
        payload: { text: 'existing text message' }
    }]);
});

test('libsignal still generates identity keys and serializes protocol messages', () => {
    const libsignal = require('libsignal');
    const protocol = require('libsignal/src/WhisperTextProtocol').textsecure;
    const identityKeyPair = libsignal.keyhelper.generateIdentityKeyPair();
    assert.equal(identityKeyPair.pubKey.length, 33);
    assert.equal(identityKeyPair.privKey.length, 32);

    const message = protocol.WhisperMessage.create({
        ephemeralKey: Buffer.from([1, 2]),
        ciphertext: Buffer.from([3, 4])
    });
    const decoded = protocol.WhisperMessage.decode(protocol.WhisperMessage.encode(message).finish());
    assert.deepEqual(Buffer.from(decoded.ephemeralKey), Buffer.from([1, 2]));
    assert.deepEqual(Buffer.from(decoded.ciphertext), Buffer.from([3, 4]));
});

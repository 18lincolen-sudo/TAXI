'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getSafeSendError } = require('./safe-send-error');

test('preserves safe Baileys error location and status diagnostics', () => {
    const error = new Error('bad-request');
    error.data = 400;
    error.output = { statusCode: 500 };
    error.stack = 'Error: bad-request\n    at query (node_modules/baileys/lib/Socket/messages-send.js:123:45)';

    assert.deepEqual(getSafeSendError(error), {
        name: 'Error',
        message: 'bad-request',
        dataCode: 400,
        httpStatus: 500,
        frames: ['at query (node_modules/baileys/lib/Socket/messages-send.js:123:45)']
    });
});

test('redacts phone numbers, URLs, and opaque tokens from error diagnostics', () => {
    const error = new Error('failed https://example.test/path?token=secret 0501234567 code 00123456');
    error.stack = `Error: ${error.message}\n    at send (token_${'x'.repeat(40)} 0501234567 00123456)`;

    const safe = getSafeSendError(error);
    assert.equal(safe.message, 'failed [url] [phone] code [otp]');
    assert.equal(safe.frames[0].includes('x'.repeat(40)), false);
    assert.equal(safe.frames[0].includes('0501234567'), false);
    assert.equal(safe.frames[0].includes('00123456'), false);
});

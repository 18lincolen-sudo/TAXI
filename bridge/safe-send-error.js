'use strict';

const redactSensitiveText = (value) => String(value || '')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\b\d{8}\b/g, '[otp]')
    .replace(/\b\+?\d[\d\s().-]{7,}\d\b/g, '[phone]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .slice(0, 240);

function getSafeSendError(error) {
    const message = redactSensitiveText(error?.message || error || 'Unknown send failure');
    const frames = typeof error?.stack === 'string'
        ? error.stack.split('\n').slice(1, 6).map(line => redactSensitiveText(line.trim()))
        : [];
    return {
        name: /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(error?.name || '') ? error.name : 'Error',
        message,
        dataCode: Number.isInteger(error?.data) ? error.data : undefined,
        httpStatus: Number.isInteger(error?.output?.statusCode) ? error.output.statusCode : undefined,
        frames
    };
}

module.exports = { getSafeSendError };

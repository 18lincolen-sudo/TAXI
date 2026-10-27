const RATING_HOST = 'taxi-pro-il.netlify.app';
const RATING_PATH = '/rate-ride';
const BUTTON_TEXT = '⭐ דרג את הנסיעה';

function validateUrlButtonMessage(message) {
    if (!message || typeof message !== 'object' || message.messageType !== 'url_button') {
        return { valid: false, error: 'Invalid URL button message' };
    }
    if (typeof message.text !== 'string' || !message.text.trim() || message.text.length > 3900) {
        return { valid: false, error: 'Invalid URL button text' };
    }
    if (message.buttonText !== BUTTON_TEXT) {
        return { valid: false, error: 'Invalid URL button label' };
    }
    if (message.footer !== undefined && (typeof message.footer !== 'string' || message.footer.length > 120)) {
        return { valid: false, error: 'Invalid URL button footer' };
    }
    if (typeof message.url !== 'string' || message.url.length > 2048) {
        return { valid: false, error: 'Invalid rating URL' };
    }

    let ratingUrl;
    try {
        ratingUrl = new URL(message.url);
    } catch {
        return { valid: false, error: 'Invalid rating URL' };
    }
    if (
        ratingUrl.protocol !== 'https:' ||
        ratingUrl.hostname !== RATING_HOST ||
        ratingUrl.port ||
        ratingUrl.username ||
        ratingUrl.password ||
        ratingUrl.pathname !== RATING_PATH ||
        ratingUrl.hash ||
        ratingUrl.searchParams.getAll('orderId').length !== 1 ||
        ratingUrl.searchParams.getAll('token').length !== 1 ||
        !ratingUrl.searchParams.get('orderId') ||
        !ratingUrl.searchParams.get('token') ||
        [...ratingUrl.searchParams.keys()].some(key => key !== 'orderId' && key !== 'token')
    ) {
        return { valid: false, error: 'Rating URL is not an allowed HTTPS rating link' };
    }

    return {
        valid: true,
        message: {
            messageType: 'url_button',
            text: message.text,
            buttonText: BUTTON_TEXT,
            url: ratingUrl.toString(),
            footer: message.footer || ''
        }
    };
}

function createRatingLinkFallback(message) {
    return `${message.text}\n${message.url}`;
}

function prepareQueuedMessage({ messageType, text, buttonText, url, footer }, buttonEnabled, maxTextLength) {
    if (messageType === 'url_button') {
        const validation = validateUrlButtonMessage({ messageType, text, buttonText, url, footer });
        if (!validation.valid) return validation;

        const message = buttonEnabled
            ? validation.message
            : createRatingLinkFallback(validation.message);
        if (typeof message === 'string' && message.length > maxTextLength) {
            return { valid: false, error: 'Rating message exceeds maximum length' };
        }
        return { valid: true, message };
    }

    if (messageType !== undefined) {
        return { valid: false, error: 'Unsupported message type' };
    }
    if (!text || typeof text !== 'string' || text.length > maxTextLength) {
        return { valid: false, error: 'Invalid or too long text content' };
    }
    return { valid: true, message: text };
}

async function sendQueuedMessage(sock, jid, message) {
    if (!message || typeof message !== 'object' || message.messageType !== 'url_button') {
        const payload = typeof message === 'object' ? message : { text: message };
        return sock.sendMessage(jid, payload);
    }

    const validation = validateUrlButtonMessage(message);
    if (!validation.valid) {
        throw new Error(validation.error);
    }

    const { text, buttonText, url, footer } = validation.message;
    const { sendButtons } = require('zqbaileys_helper');
    return sendButtons(sock, jid, {
        text,
        footer,
        buttons: [{
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({ display_text: buttonText, url })
        }]
    }, { messageId: message.messageId });
}

module.exports = {
    BUTTON_TEXT,
    createRatingLinkFallback,
    prepareQueuedMessage,
    sendQueuedMessage,
    validateUrlButtonMessage
};

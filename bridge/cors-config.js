const PRODUCTION_ORIGINS = [
    'https://taxi-pro-il.netlify.app',
    'https://taxipro-il.netlify.app',
    'https://admenachem-il.netlify.app'
];

function parseCorsOrigins(value) {
    const origins = String(value || '')
        .split(',')
        .map(origin => origin.trim())
        .filter(Boolean);

    if (origins.includes('*')) return '*';
    return [...new Set([...PRODUCTION_ORIGINS, ...origins])];
}

module.exports = { parseCorsOrigins };

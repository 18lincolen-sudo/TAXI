function parseCorsOrigins(value) {
    const origins = String(value || '')
        .split(',')
        .map(origin => origin.trim())
        .filter(Boolean);

    return origins.length === 0 || origins.includes('*') ? '*' : origins;
}

module.exports = { parseCorsOrigins };

/**
 * Phone number normalization utility
 * Normalizes Israeli numbers locally and keeps other numbers as digits
 * 
 * @param phone - Phone number in any format
 * @returns Normalized phone number
 * 
 * @example
 * normalizePhone('052-5296014') // '0525296014'
 * normalizePhone('+972-52-5296014') // '0525296014'
 * normalizePhone('+1 (555) 123-4567') // '15551234567'
 */
export const normalizePhone = (phone: string): string => {
    if (!phone) return '';

    // Remove all non-digit characters
    let p = phone.replace(/\D/g, '');

    // Convert only valid Israeli country-code forms to local notation.
    if (/^972\d{8,9}$/.test(p)) {
        p = '0' + p.substring(3);
    }

    // Add leading zero if missing for Israeli mobile (9 digits starting with 5)
    if (p.length === 9 && p.startsWith('5')) {
        p = '0' + p;
    }

    // Add the missing zero for Israeli landlines.
    if (p.length === 8 && /^[23489]/.test(p)) {
        p = '0' + p;
    }

    return p;
};

/**
 * Validates a phone number (Israeli or International)
 * @param phone - Phone number to validate
 * @returns true if valid
 */
export const isValidPhone = (phone: string): boolean => {
    const p = normalizePhone(phone);

    // Israel mobile and landline formats supported by the WhatsApp bridge.
    if (/^05\d{8}$/.test(p) || /^0[23489]\d{7}$/.test(p)) return true;

    // International numbers are retained in E.164 digits-only form.
    if (/^[1-9]\d{9,14}$/.test(p)) return true;

    return false;
};

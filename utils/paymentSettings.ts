import { Order, SystemSettings } from '../types';

export const arePaymentRequestsEnabled = (settings: SystemSettings = {}): boolean => {
    const value = settings.PAYMENT_REQUESTS_ENABLED ??
        settings.PAYMENTREQUESTSENABLED ??
        settings.paymentRequestsEnabled;
    return String(value ?? 'FALSE').trim().toUpperCase() !== 'FALSE';
};

export const isOrderPaymentExempt = (order: Pick<Order, 'paymentBypassed' | 'paymentExemption'>): boolean => {
    const exemption = String(order.paymentExemption || '').trim().toUpperCase();
    return order.paymentBypassed === true ||
        String(order.paymentBypassed || '').trim().toLowerCase() === 'true' ||
        exemption === 'GLOBAL_PAUSE' ||
        exemption === 'FREE_RIDE';
};

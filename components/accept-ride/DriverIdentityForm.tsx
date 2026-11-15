import React, { useState } from 'react';
import { User, CheckCircle, Phone, MapPin, AlertCircle, Check } from 'lucide-react';
import { Checkbox } from '../ui/Checkbox';
import { DriverMap } from '../DriverMap';
import { DriverTermsDialog } from './DriverTermsDialog';

interface DriverIdentityFormProps {
    identityType: 'telegram' | 'phone' | null;
    tgUser: any;
    phoneNumber: string;
    setPhoneNumber: (val: string) => void;
    setIdentityType: (val: 'telegram' | 'phone' | null) => void;
    agreedToTerms: boolean;
    setAgreedToTerms: (val: boolean) => void;
    /** True when this phone already accepted the terms on this device. */
    termsRemembered: boolean;
    handleConfirmAndAccept: () => void;
    authError: string;
    offerData: any; // Add offerData prop
}

export const DriverIdentityForm: React.FC<DriverIdentityFormProps> = ({
    identityType,
    tgUser,
    phoneNumber,
    setPhoneNumber,
    setIdentityType,
    agreedToTerms,
    setAgreedToTerms,
    termsRemembered,
    handleConfirmAndAccept,
    authError,
    offerData
}) => {
    const [isTermsOpen, setIsTermsOpen] = useState(false);

    const formatAddress = (exactAddress?: string, address?: string) => {
        const exact = exactAddress?.trim();
        const general = address?.trim();
        if (exact && general && !exact.includes(general)) return `${exact}, ${general}`;
        return exact || general || 'כתובת לא זמינה';
    };

    const isTelegram = identityType === 'telegram' && !!tgUser;
    const phoneDigits = phoneNumber.replace(/\D/g, '');
    const isPhoneReady = isTelegram || phoneDigits.length >= 9;
    const hasConsent = termsRemembered || agreedToTerms;
    const blockedReason = !isPhoneReady
        ? 'הקלידו את מספר הטלפון שלכם כדי לאשר את הנסיעה.'
        : !hasConsent
            ? 'סמנו את תיבת ההסכמה לתנאים כדי לאשר את הנסיעה.'
            : '';

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Offer details: what the driver needs to decide, in large type */}
            {offerData && (
                <section className="driver-offer-card" aria-label="פרטי הנסיעה">
                    <div className="driver-offer-price">
                        <span className="driver-offer-price-label">מחיר הנסיעה</span>
                        <bdi className="driver-offer-price-value" dir="ltr">₪{offerData.price ?? 0}</bdi>
                    </div>
                    <div className="driver-offer-route">
                        <div className="driver-offer-stop">
                            <MapPin className="driver-offer-pin driver-offer-pin--pickup" aria-hidden="true" />
                            <div>
                                <p className="driver-offer-stop-label">איסוף</p>
                                <p className="driver-offer-stop-address">
                                    {formatAddress(
                                        offerData.pickupExactAddress ?? offerData.pickup_exact_address,
                                        offerData.pickupAddress ?? offerData.pickup_address
                                    )}
                                </p>
                            </div>
                        </div>
                        <div className="driver-offer-stop">
                            <MapPin className="driver-offer-pin driver-offer-pin--destination" aria-hidden="true" />
                            <div>
                                <p className="driver-offer-stop-label">יעד</p>
                                <p className="driver-offer-stop-address">
                                    {formatAddress(
                                        offerData.destinationExactAddress ?? offerData.destination_exact_address,
                                        offerData.destinationAddress ?? offerData.destination_address
                                    )}
                                </p>
                            </div>
                        </div>
                    </div>
                    <DriverMap
                        apiKey={offerData.google_maps_api_key || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}
                        pickupLat={offerData.pickupLat}
                        pickupLng={offerData.pickupLng}
                        destLat={offerData.destinationLat ?? offerData.destLat}
                        destLng={offerData.destinationLng ?? offerData.destLng}
                        showUserLocation={false}
                        className="driver-offer-map"
                    />
                </section>
            )}

            <h2 className="driver-accept-title">לקבל את הנסיעה?</h2>

            {/* Identity */}
            <div className="driver-accept-identity">
                {isTelegram ? (
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center text-white font-bold text-xl shadow-md flex-shrink-0">
                            {tgUser.photo_url ? <img src={tgUser.photo_url} alt="" className="w-full h-full rounded-full" /> : <User className="w-6 h-6" />}
                        </div>
                        <div className="flex-1">
                            <p className="driver-field-label">מזוהה כמשתמש טלגרם</p>
                            <p className="font-bold text-slate-800 text-lg">
                                {tgUser.first_name} {tgUser.last_name}
                            </p>
                        </div>
                        <CheckCircle className="text-green-500 flex-shrink-0 w-6 h-6" aria-hidden="true" />
                    </div>
                ) : (
                    <div>
                        <label htmlFor="driver-accept-phone" className="driver-field-label">מספר הטלפון שלך</label>
                        <div className="relative">
                            <input
                                id="driver-accept-phone"
                                type="tel"
                                inputMode="numeric"
                                autoComplete="tel"
                                className={`driver-accept-phone-input w-full pl-12 pr-12 bg-white border rounded-xl font-bold text-slate-900 outline-none transition text-left ${isPhoneReady ? 'border-green-500' : 'border-gray-300'}`}
                                placeholder="0501234567"
                                value={phoneNumber}
                                aria-invalid={!!authError}
                                aria-describedby={authError ? 'driver-accept-error' : undefined}
                                onChange={e => {
                                    setPhoneNumber(e.target.value);
                                    if (identityType !== 'phone') setIdentityType('phone');
                                }}
                                dir="ltr"
                            />
                            <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                            {isPhoneReady && (
                                <CheckCircle className="absolute right-4 top-1/2 -translate-y-1/2 text-green-500" size={22} aria-hidden="true" />
                            )}
                        </div>
                        <p className="driver-accept-note">באישור הנסיעה אתם מצהירים שזה מספר הטלפון שלכם.</p>
                    </div>
                )}
            </div>

            {authError && (
                <p id="driver-accept-error" role="alert" className="tp-field-error"><AlertCircle size={18} aria-hidden="true" />{authError}</p>
            )}

            {/* Legal consent: asked once per phone number on this device */}
            {termsRemembered ? (
                <p className="driver-consent-remembered">
                    <Check size={18} aria-hidden="true" />
                    <span>אישרת את תנאי השימוש במכשיר הזה.</span>
                    <button type="button" onClick={() => setIsTermsOpen(true)} className="driver-consent-link">קריאת התנאים</button>
                </p>
            ) : (
                <div className="driver-consent-block">
                    <Checkbox
                        checked={agreedToTerms}
                        onChange={setAgreedToTerms}
                        color="emerald"
                        size="md"
                        label={
                            <span className="driver-consent-text">
                                אני מסכים/ה לתנאי השימוש ולמדיניות הפרטיות. ידוע לי שפרטי הלקוח יישלחו אליי לאחר האישור.
                            </span>
                        }
                    />
                    <button type="button" onClick={() => setIsTermsOpen(true)} className="tp-action-quiet">
                        קריאת התנאים ומדיניות הפרטיות
                    </button>
                </div>
            )}

            {/* Primary action */}
            <button
                type="button"
                onClick={handleConfirmAndAccept}
                disabled={!!blockedReason}
                aria-describedby={blockedReason ? 'driver-accept-hint' : undefined}
                className="tp-cta tp-cta--go"
            >
                <Check size={24} aria-hidden="true" />
                אשר נסיעה
            </button>
            {blockedReason && <p id="driver-accept-hint" className="tp-cta-hint">{blockedReason}</p>}

            <DriverTermsDialog isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </div>
    );
};

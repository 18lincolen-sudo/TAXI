import React from 'react';
import { User, CheckCircle, Phone, ShieldCheck, MapPin, DollarSign } from 'lucide-react';
import { Checkbox } from '../ui/Checkbox';
import { DriverMap } from '../DriverMap';

interface DriverIdentityFormProps {
    identityType: 'telegram' | 'phone' | null;
    tgUser: any;
    phoneNumber: string;
    setPhoneNumber: (val: string) => void;
    setIdentityType: (val: 'telegram' | 'phone' | null) => void;
    agreedToTerms: boolean;
    setAgreedToTerms: (val: boolean) => void;
    handleConfirmAndAccept: () => void;
    authPending: boolean;
    authLink: string;
    authError: string;
    cancelAuth: () => void;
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
    handleConfirmAndAccept,
    authPending,
    authLink,
    authError,
    cancelAuth,
    offerData
}) => {
    const formatAddress = (exactAddress?: string, address?: string) => {
        const exact = exactAddress?.trim();
        const general = address?.trim();
        if (exact && general && !exact.includes(general)) return `${exact}, ${general}`;
        return exact || general || 'כתובת לא זמינה';
    };

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Offer Details Card */}
            {offerData && (
                <div className="mb-6">
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                        <div className="flex items-start gap-4">
                            {/* Map Preview */}
                            <div className="flex-shrink-0">
                                <DriverMap
                                    apiKey={offerData.google_maps_api_key || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}
                                    pickupLat={offerData.pickupLat}
                                    pickupLng={offerData.pickupLng}
                                    destLat={offerData.destinationLat ?? offerData.destLat}
                                    destLng={offerData.destinationLng ?? offerData.destLng}
                                    showUserLocation={false}
                                    className="h-24 w-24 rounded-md"
                                />
                            </div>
                            <div className="flex-1 space-y-2">
                                <div className="flex items-start gap-2">
                                    <MapPin className="text-blue-500 w-5 h-5" />
                                    <p className="text-slate-900 font-medium">
                                        <span className="font-bold">איסוף: </span>
                                        {formatAddress(
                                            offerData.pickupExactAddress ?? offerData.pickup_exact_address,
                                            offerData.pickupAddress ?? offerData.pickup_address
                                        )}
                                    </p>
                                </div>
                                <div className="flex items-start gap-2">
                                    <MapPin className="text-red-500 w-5 h-5" />
                                    <p className="text-slate-900 font-medium">
                                        <span className="font-bold">יעד: </span>
                                        {formatAddress(
                                            offerData.destinationExactAddress ?? offerData.destination_exact_address,
                                            offerData.destinationAddress ?? offerData.destination_address
                                        )}
                                    </p>
                                </div>
                            </div>
                            <div className="flex-shrink-0 flex items-center space-x-2">
                                <DollarSign className="text-gold-500 w-6 h-6" />
                                <p className="text-slate-900 font-bold text-lg" dir="ltr">₪{offerData.price ?? 0}</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <h2 className="text-xl sm:text-2xl font-black text-slate-800 mb-2 text-center">אישור קבלת נסיעה</h2>
            <p className="text-gray-500 text-center mb-5 sm:mb-8 text-xs sm:text-sm">
                אנא אשר את פרטי הזיהוי שלך כדי לקבל את הנסיעה.
            </p>

            {/* Identity Card */}
            <div className="bg-slate-50 p-3 sm:p-4 rounded-2xl border border-slate-200 mb-4 sm:mb-6">
                {identityType === 'telegram' ? (
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 bg-blue-500 rounded-full flex items-center justify-center text-white font-bold text-lg sm:text-xl shadow-md flex-shrink-0">
                            {tgUser.photo_url ? <img src={tgUser.photo_url} alt="" className="w-full h-full rounded-full" /> : <User className="w-5 h-5 sm:w-6 sm:h-6" />}
                        </div>
                        <div className="flex-1">
                            <p className="text-[10px] sm:text-xs md:text-sm text-gray-500 font-bold uppercase tracking-wide">מזוהה כמשתמש טלגרם</p>
                            <p className="font-bold text-slate-800 text-sm sm:text-base md:text-lg">
                                {tgUser.first_name} {tgUser.last_name}
                            </p>
                        </div>
                        <CheckCircle className="text-green-500 flex-shrink-0 w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                ) : (
                    <div>
                        <label className="block text-[10px] sm:text-xs md:text-sm font-bold text-gray-500 mb-2 uppercase tracking-wide">מספר הנייד שלך</label>
                        <div className="relative">
                            <input
                                type="tel"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                className={`w-full p-3.5 sm:p-4 pl-10 sm:pl-12 pr-10 sm:pr-12 bg-white border rounded-xl text-base sm:text-lg font-bold text-slate-900 focus:ring-2 focus:ring-yellow-400 outline-none transition text-left
                                    ${phoneNumber.length >= 9 ? 'border-green-500 bg-green-50/30' : 'border-gray-300'}`}
                                placeholder="050-0000000"
                                value={phoneNumber}
                                onChange={e => setPhoneNumber(e.target.value)}
                                dir="ltr"
                            />
                            <Phone className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                            {phoneNumber.length >= 9 && (
                                <CheckCircle className="absolute right-4 top-1/2 -translate-y-1/2 text-green-500" size={20} />
                            )}
                        </div>
                    </div>
                )}

                {identityType === null && (
                    <div>
                        <label className="block text-[10px] sm:text-xs md:text-sm font-bold text-gray-500 mb-2 uppercase tracking-wide">הזן מספר נייד לזיהוי</label>
                        <div className="relative">
                            <input
                                type="tel"
                                className="w-full p-3.5 sm:p-4 pl-10 sm:pl-12 bg-white border border-gray-300 rounded-xl text-base sm:text-lg font-bold text-slate-900 focus:ring-2 focus:ring-yellow-400 outline-none transition text-left"
                                placeholder="050-0000000"
                                value={phoneNumber}
                                disabled={authPending}
                                onChange={e => {
                                    setPhoneNumber(e.target.value);
                                    setIdentityType('phone'); // Switch to phone mode on type
                                }}
                                dir="ltr"
                            />
                            <Phone className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                        </div>
                    </div>
                )}
            </div>

            {authPending && (
                <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <p className="font-bold">שלחו את הודעת האימות מחשבון הוואטסאפ של הנהג.</p>
                    <p className="mt-1">לאחר האימות נחזור לכאן ונמשיך לאשר את הנסיעה.</p>
                    <a
                        href={authLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg border border-emerald-700 px-4 font-bold underline"
                    >
                        פתיחת וואטסאפ
                    </a>
                    <button type="button" onClick={cancelAuth} className="mr-3 underline">
                        ביטול
                    </button>
                </div>
            )}
            {authError && <p role="alert" className="mb-4 text-sm font-bold text-red-600">{authError}</p>}

            {/* Legal Consent */}
            <div className="mb-5 sm:mb-8 p-3 hover:bg-gray-50 rounded-lg transition">
                <Checkbox
                    checked={agreedToTerms}
                    onChange={setAgreedToTerms}
                    disabled={authPending}
                    color="emerald"
                    size="md"
                    label={
                        <span className="text-xs text-gray-500 leading-tight">
                            אני מאשר/ת את זיהויי במערכת ומסכים/ה ל<a href="/privacy-policy" target="_blank" className="text-blue-600 underline">תנאי השימוש</a> ול<a href="/privacy-policy" target="_blank" className="text-blue-600 underline">מדיניות הפרטיות</a>. ידוע לי שפרטי הלקוח ישלחו אליי לאחר האישור.
                        </span>
                    }
                />
            </div>

            {/* Primary Action Button */}
            <button
                onClick={handleConfirmAndAccept}
                disabled={!agreedToTerms || (identityType === 'phone' && phoneNumber.length < 9)}
                className="w-full h-11 sm:h-14 bg-gold-500 text-midnight-950 font-semibold rounded-md sm:text-lg flex items-center justify-center gap-2 hover:bg-gold-400 transition disabled:opacity-50"
            >
                אשר נסיעה וקבלת פרטים
            </button>
        </div>
    );
};

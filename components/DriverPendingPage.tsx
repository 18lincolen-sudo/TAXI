import React from 'react';
import { Clock, AlertCircle, Phone } from 'lucide-react';

interface DriverPendingPageProps {
    driverName?: string;
    driverPhone?: string;
    onLogout: () => void;
}

/**
 * MISSING-004 FIX: Onboarding screen shown to newly registered drivers
 * whose account status is 'pending_approval'. Prevents confusion by 
 * explaining the review process clearly.
 */
export const DriverPendingPage: React.FC<DriverPendingPageProps> = ({ driverName, driverPhone, onLogout }) => {
    return (
        <div
            className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex flex-col items-center justify-center px-6 text-white"
            dir="rtl"
        >
            {/* Icon */}
            <div className="w-24 h-24 bg-amber-400 rounded-3xl flex items-center justify-center mb-8 shadow-2xl shadow-amber-400/30">
                <Clock size={44} className="text-slate-900" />
            </div>

            {/* Title */}
            <h1 className="text-3xl font-black text-center mb-3">
                {driverName ? `שלום, ${driverName.split(' ')[0]}` : 'בקשתך התקבלה!'}
            </h1>
            <p className="text-slate-400 text-center text-base leading-relaxed max-w-xs mb-8">
                הצטרפותך למערכת ממתינה לאישור מנהל.
                <br />
                בדרך כלל מדובר ב-<span className="text-white font-bold">1–24 שעות</span>.
                <br />
                תקבל הודעת וואטסאפ כאשר תאושר.
            </p>

            {/* Status Badge */}
            <div className="bg-amber-500/20 border border-amber-400/30 rounded-2xl px-6 py-4 mb-8 w-full max-w-xs text-center">
                <p className="text-xs text-amber-400 font-black uppercase tracking-widest mb-1">סטטוס</p>
                <p className="text-lg font-black text-amber-300">ממתין לאישור</p>
                {driverPhone && (
                    <p className="text-xs text-slate-400 mt-2 flex items-center justify-center gap-1">
                        <Phone size={11} /> {driverPhone}
                    </p>
                )}
            </div>

            {/* Info Card */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5 w-full max-w-xs mb-8">
                <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-3">מה קורה עכשיו?</p>
                <ol className="space-y-2.5">
                    {[
                        'הבקשה שלך נשלחה לצוות הניהול',
                        'נבדוק את פרטיך ומסמכיך',
                        'תקבל הודעת וואטסאפ עם תשובה',
                        'לאחר אישור תוכל להיכנס ולקבל נסיעות',
                    ].map((step, i) => (
                        <li key={i} className="flex items-start gap-3">
                            <span className="w-6 h-6 bg-amber-400/20 text-amber-400 rounded-full text-xs font-black flex items-center justify-center flex-shrink-0 mt-0.5">
                                {i + 1}
                            </span>
                            <span className="text-sm text-slate-300">{step}</span>
                        </li>
                    ))}
                </ol>
            </div>

            {/* Alert */}
            <div className="bg-blue-500/10 border border-blue-400/20 rounded-xl p-4 w-full max-w-xs mb-8 flex gap-3">
                <AlertCircle size={18} className="text-blue-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-slate-300">
                    אם לא קיבלת תשובה תוך 24 שעות,{' '}
                    <span className="text-blue-400 font-bold">צור קשר עם המנהל ישירות באמצעות וואטסאפ.</span>
                </p>
            </div>

            {/* Logout */}
            <button
                onClick={onLogout}
                className="text-slate-300 hover:text-white text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-blue-400 rounded-lg px-2 py-1"
            >
                התנתק
            </button>
        </div>
    );
};

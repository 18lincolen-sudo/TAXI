import React, { useEffect } from 'react';
import { CheckCircle, Zap, DollarSign, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DRIVER_ROUTES } from '../../config/routes';

interface AcceptRideSuccessProps {
    orderId: string | null;
    confirmedPhone: string;
    tgUser: any;
    phoneNumber: string;
    handleClose: () => void;
}

export const AcceptRideSuccess: React.FC<AcceptRideSuccessProps> = ({
    orderId,
    confirmedPhone,
    tgUser,
    phoneNumber,
    handleClose
}) => {
    const navigate = useNavigate();
    const targetPhone = confirmedPhone || phoneNumber || (tgUser?.phone_number) || '';

    useEffect(() => {
        if (!orderId) return;
        const timer = window.setTimeout(() => {
            if (targetPhone) localStorage.setItem('driver_phone', targetPhone);
            const search = `?phone=${encodeURIComponent(targetPhone)}`;
            if (!localStorage.getItem('taxi_driver_token')) {
                navigate(DRIVER_ROUTES.login, {
                    replace: true,
                    state: { from: { pathname: `/ride/${orderId}`, search } }
                });
                return;
            }
            navigate(`/ride/${orderId}${search}`, { replace: true });
        }, 1400);
        return () => window.clearTimeout(timer);
    }, [navigate, orderId, targetPhone]);

    return (
        <div className="text-center animate-in zoom-in duration-300 w-full max-w-md mx-auto px-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4 sm:mb-5 md:mb-6 ring-4 ring-emerald-500/10">
                <CheckCircle className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 text-emerald-500" />
            </div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 mb-2">הנסיעה שלך!</h2>
            <p className="text-gray-500 text-sm sm:text-base md:text-lg mb-4 sm:mb-6 md:mb-8 leading-relaxed">
                הנסיעה שוריינה עבורך! כדי לקבל את פרטי הלקוח המלאים והכתובת המדויקת, יש להסדיר את עמלת התחנה.
            </p>

            <div className="bg-orange-50 border border-orange-100 p-3 sm:p-4 md:p-5 rounded-xl mb-5 sm:mb-6 md:mb-8 animate-pulse">
                <p className="text-orange-800 font-bold text-xs sm:text-sm md:text-base flex items-center justify-center gap-2">
                    <Zap size={16} />
                    שימו לב: חובה להסדיר תשלום תוך 5 דקות!
                </p>
            </div>

            <p className="text-blue-700 font-bold text-sm mb-4 flex items-center justify-center gap-2" role="status" aria-live="polite">
                <Loader2 size={16} className="animate-spin" />
                עוברים עכשיו למסך פרטי הנסיעה…
            </p>

            <button
                onClick={() => {
                    if (targetPhone) {
                        localStorage.setItem('driver_phone', targetPhone);
                    }
                    if (!localStorage.getItem('taxi_driver_token')) {
                        navigate(DRIVER_ROUTES.login, {
                            state: { from: { pathname: `/ride/${orderId}`, search: `?phone=${encodeURIComponent(targetPhone)}` } }
                        });
                        return;
                    }
                    navigate(`/ride/${orderId}?phone=${encodeURIComponent(targetPhone)}`);
                }}
                className="w-full mb-3 py-3 sm:py-4 md:py-5 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-900 rounded-2xl font-bold text-sm sm:text-base md:text-lg shadow-lg shadow-amber-400/25 hover:from-amber-300 hover:to-amber-400 transition flex items-center justify-center gap-3 min-h-12 sm:min-h-14"
            >
                <DollarSign size={20} />
                תשלום עמלה (לחץ כאן)
            </button>

            <button
                onClick={handleClose}
                className="w-full py-3 sm:py-4 md:py-5 bg-blue-600 text-white rounded-2xl font-bold text-sm sm:text-base md:text-lg hover:bg-blue-700 transition shadow-lg shadow-blue-500/20 min-h-12 sm:min-h-14"
            >
                סגור חלונית
            </button>
        </div>
    );
};

import React, { useEffect } from 'react';
import { CheckCircle, DollarSign, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DRIVER_ROUTES } from '../../config/routes';
import { DriverStatePanel } from '../DriverStatePanel';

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
        <DriverStatePanel
            icon={CheckCircle}
            title="הנסיעה שויכה אליך"
            tone="success"
            className="w-full max-w-md mx-auto"
            description={
              <p>
                הנסיעה שוריינה עבורך! כדי לקבל את פרטי הלקוח המלאים והכתובת המדויקת, יש להסדיר את עמלת התחנה.
              </p>
            }
        >

            <div className="driver-state-callout driver-state-callout-warning">
                <p className="font-bold flex items-center justify-center gap-2">
                    שימו לב: חובה להסדיר תשלום תוך 5 דקות!
                </p>
            </div>

            <p className="driver-state-progress">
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
                className="driver-state-primary-button"
            >
                <DollarSign size={20} />
                תשלום עמלה (לחץ כאן)
            </button>

            <button
                onClick={handleClose}
                className="driver-state-secondary-button"
            >
                סגור חלונית
            </button>
        </DriverStatePanel>
    );
};

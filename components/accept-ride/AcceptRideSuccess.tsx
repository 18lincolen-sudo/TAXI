import React, { useCallback, useEffect, useRef } from 'react';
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

    const paymentPath = orderId
        ? `${DRIVER_ROUTES.payment}?${new URLSearchParams({
            orderId,
            ...(targetPhone ? { phone: targetPhone } : {})
        }).toString()}`
        : DRIVER_ROUTES.payment;
    const redirectTimer = useRef<number | null>(null);
    const hasNavigated = useRef(false);

    const continueToPayment = useCallback(() => {
        if (!orderId || hasNavigated.current) return;
        hasNavigated.current = true;
        if (redirectTimer.current !== null) {
            window.clearTimeout(redirectTimer.current);
            redirectTimer.current = null;
        }
        if (targetPhone) localStorage.setItem('driver_phone', targetPhone);
        navigate(paymentPath, { replace: true });
    }, [navigate, orderId, paymentPath, targetPhone]);

    useEffect(() => {
        if (!orderId || hasNavigated.current) return;
        redirectTimer.current = window.setTimeout(continueToPayment, 900);
        return () => {
            if (redirectTimer.current !== null) {
                window.clearTimeout(redirectTimer.current);
                redirectTimer.current = null;
            }
        };
    }, [continueToPayment, orderId]);

    const closeSuccess = () => {
        hasNavigated.current = true;
        if (redirectTimer.current !== null) {
            window.clearTimeout(redirectTimer.current);
            redirectTimer.current = null;
        }
        handleClose();
    };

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
                עוברים עכשיו למסך התשלום…
            </p>

            <button
                onClick={continueToPayment}
                className="driver-state-primary-button"
            >
                <DollarSign size={20} />
                המשך לתשלום עמלה
            </button>

            <button
                onClick={closeSuccess}
                className="driver-state-secondary-button"
            >
                סגור חלונית
            </button>
        </DriverStatePanel>
    );
};

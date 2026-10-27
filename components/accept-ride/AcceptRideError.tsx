import React from 'react';
import { Lock, AlertTriangle } from 'lucide-react';
import { DriverStatePanel } from '../DriverStatePanel';

interface AcceptRideErrorProps {
    status: 'taken' | 'error';
    errorMessage: string;
    takenDetails: { by: string };
    handleClose: () => void;
    onPortal: () => void;
}

export const AcceptRideError: React.FC<AcceptRideErrorProps> = ({
    status,
    errorMessage,
    takenDetails,
    handleClose,
    onPortal
}) => {
    return (
        <DriverStatePanel
            icon={status === 'taken' ? Lock : AlertTriangle}
            title={status === 'taken' ? 'הנסיעה כבר נתפסה' : 'לא הצלחנו להשלים את הפעולה'}
            tone={status === 'taken' ? 'warning' : 'danger'}
            className="w-full max-w-md mx-auto"
            description={
              <p>{status === 'taken'
                    ? `הנהג ${takenDetails.by} כבר קיבל את הנסיעה. תודה שבדקת — אפשר להמשיך לנסיעה אחרת בפורטל.`
                    : errorMessage || 'אירעה שגיאה בטעינת הנסיעה.'}</p>
            }
        >

            <div className={`driver-state-callout ${status === 'taken' ? 'driver-state-callout-warning' : 'driver-state-callout-danger'}`}>
                <AlertTriangle size={18} />
                {status === 'taken' ? 'ההצעה כבר אינה זמינה לקבלה' : 'אפשר לחזור ולנסות שוב או לפנות לתמיכה.'}
            </div>

            {status === 'taken' ? (
                <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                    <button onClick={onPortal} className="driver-state-primary-button">
                        מעבר לפורטל הנהגים
                    </button>
                    <button onClick={handleClose} className="driver-state-secondary-button">
                        יציאה
                    </button>
                </div>
            ) : (
                <button onClick={onPortal} className="driver-state-primary-button">
                    חזרה לאזור הנהג
                </button>
            )}
        </DriverStatePanel>
    );
};

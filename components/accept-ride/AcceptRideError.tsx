import React from 'react';
import { Lock, AlertTriangle } from 'lucide-react';
import { DriverStatePanel } from '../DriverStatePanel';

interface AcceptRideErrorProps {
    status: 'taken' | 'error';
    errorMessage: string;
    takenDetails: { by: string };
    handleClose: () => void;
}

export const AcceptRideError: React.FC<AcceptRideErrorProps> = ({
    status,
    errorMessage,
    takenDetails,
    handleClose
}) => {
    return (
        <DriverStatePanel
            icon={status === 'taken' ? Lock : AlertTriangle}
            title={status === 'taken' ? 'הנסיעה כבר נתפסה' : 'לא הצלחנו להשלים את הפעולה'}
            tone={status === 'taken' ? 'warning' : 'danger'}
            className="w-full max-w-md mx-auto"
            description={
              <p>{status === 'taken'
                    ? `ההזמנה נלקחה על ידי הנהג: ${takenDetails.by}`
                    : errorMessage || 'אירעה שגיאה בטעינת הנסיעה.'}</p>
            }
        >

            <div className={`driver-state-callout ${status === 'taken' ? 'driver-state-callout-warning' : 'driver-state-callout-danger'}`}>
                <AlertTriangle size={18} />
                {status === 'taken' ? 'ההצעה כבר אינה זמינה לקבלה' : 'אפשר לחזור ולנסות שוב או לפנות לתמיכה.'}
            </div>

            <button
                onClick={handleClose}
                className="driver-state-primary-button"
            >
                חזרה לאזור הנהג
            </button>
        </DriverStatePanel>
    );
};

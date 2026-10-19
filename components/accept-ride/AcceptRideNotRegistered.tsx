import React from 'react';
import { User, Zap } from 'lucide-react';
import { DriverStatePanel } from '../DriverStatePanel';

interface AcceptRideNotRegisteredProps {
    goToRegistration: () => void;
}

export const AcceptRideNotRegistered: React.FC<AcceptRideNotRegisteredProps> = ({ goToRegistration }) => {
    return (
        <DriverStatePanel
            icon={User}
            title="צריך להשלים רישום נהג"
            tone="info"
            className="w-full max-w-md mx-auto"
            description={<p>הרישום קצר וחד־פעמי. לאחר השלמתו אפשר להמשיך בתהליך קבלת הנסיעה.</p>}
        >
            <button onClick={goToRegistration} className="driver-state-primary-button">
                <Zap size={18} />
                המשך לרישום
            </button>
        </DriverStatePanel>
    );
};

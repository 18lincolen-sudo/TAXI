import React from 'react';
import { Clock, AlertCircle, Phone, ShieldAlert } from 'lucide-react';
import { DriverStatePanel } from './DriverStatePanel';

interface DriverPendingPageProps {
    driverName?: string;
    driverPhone?: string;
    status?: 'pending_approval' | 'blocked';
    onLogout: () => void;
}

/** Displays actionable guidance for a pending or blocked driver account. */
export const DriverPendingPage: React.FC<DriverPendingPageProps> = ({ driverName, driverPhone, status = 'pending_approval', onLogout }) => {
    const isBlocked = status === 'blocked';
    return (
        <div className="driver-state-page" dir="rtl">
            <DriverStatePanel
                icon={isBlocked ? ShieldAlert : Clock}
                title={isBlocked ? 'הגישה לחשבון הוגבלה' : driverName ? `שלום, ${driverName.split(' ')[0]}` : 'הבקשה התקבלה'}
                tone={isBlocked ? 'danger' : 'warning'}
                className="w-full max-w-lg"
                description={
                    isBlocked
                        ? <p>חשבון הנהג הוגבל על ידי מנהל התחנה. יש לפנות למנהל התחנה לבירור לפני ניסיון התחברות נוסף.</p>
                        : <p>ההצטרפות ממתינה לאישור מנהל. לאחר האישור אפשר להתחבר מחדש לאזור הנהג.</p>
                }
            >
                <div className={`driver-state-callout ${isBlocked ? 'driver-state-callout-danger' : 'driver-state-callout-warning'}`}>
                    <span className="font-bold">סטטוס: {isBlocked ? 'חסום' : 'ממתין לאישור'}</span>
                    {driverPhone && <span className="flex items-center gap-2" dir="ltr"><Phone size={15} />{driverPhone}</span>}
                </div>
                {!isBlocked && <div className="driver-state-steps">
                    <h3>מה קורה עכשיו?</h3>
                    <ol>
                        {[
                            'הבקשה נשלחה לצוות הניהול',
                            'נבדוק את הפרטים והמסמכים',
                            'נשלח עדכון ב-WhatsApp',
                            'לאחר האישור אפשר להתחיל לקבל נסיעות',
                        ].map((step, i) => <li key={step}><span>{i + 1}</span>{step}</li>)}
                    </ol>
                </div>}
                {!isBlocked && <div className="driver-state-callout driver-state-callout-info">
                    <AlertCircle size={18} />
                    אם הבקשה מתעכבת, אפשר לפנות למנהל התחנה.
                </div>}
                <button onClick={onLogout} className="driver-state-secondary-button">התנתק</button>
            </DriverStatePanel>
        </div>
    );
};

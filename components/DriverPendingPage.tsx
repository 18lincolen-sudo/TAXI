import React from 'react';
import { Clock, AlertCircle, Phone } from 'lucide-react';
import { DriverStatePanel } from './DriverStatePanel';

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
        <div className="driver-state-page" dir="rtl">
            <DriverStatePanel
                icon={Clock}
                title={driverName ? `שלום, ${driverName.split(' ')[0]}` : 'הבקשה התקבלה'}
                tone="warning"
                className="w-full max-w-lg"
                description={
                    <p>
                        ההצטרפות ממתינה לאישור מנהל. בדרך כלל התהליך אורך <strong>1–24 שעות</strong>;
                        נשלח הודעת WhatsApp כשהחשבון יאושר.
                    </p>
                }
            >
                <div className="driver-state-callout driver-state-callout-warning">
                    <span className="font-bold">סטטוס: ממתין לאישור</span>
                    {driverPhone && <span className="flex items-center gap-2" dir="ltr"><Phone size={15} />{driverPhone}</span>}
                </div>
                <div className="driver-state-steps">
                    <h3>מה קורה עכשיו?</h3>
                    <ol>
                        {[
                            'הבקשה נשלחה לצוות הניהול',
                            'נבדוק את הפרטים והמסמכים',
                            'נשלח עדכון ב-WhatsApp',
                            'לאחר האישור אפשר להתחיל לקבל נסיעות',
                        ].map((step, i) => <li key={step}><span>{i + 1}</span>{step}</li>)}
                    </ol>
                </div>
                <div className="driver-state-callout driver-state-callout-info">
                    <AlertCircle size={18} />
                    אם לא התקבל עדכון תוך 24 שעות, אפשר לפנות למנהל התחנה.
                </div>
                <button onClick={onLogout} className="driver-state-secondary-button">התנתק</button>
            </DriverStatePanel>
        </div>
    );
};

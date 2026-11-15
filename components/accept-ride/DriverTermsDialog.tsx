import React, { useId } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface DriverTermsDialogProps {
    isOpen: boolean;
    onClose: () => void;
}

/**
 * Terms summary shown on top of the current screen. It never navigates, so a
 * half-filled registration or acceptance form stays exactly as it was.
 */
export const DriverTermsDialog: React.FC<DriverTermsDialogProps> = ({ isOpen, onClose }) => {
    const titleId = useId();
    const focusTrapRef = useFocusTrap(isOpen, onClose);

    if (!isOpen) return null;

    return (
        <div className="tp-dialog-backdrop" onClick={onClose}>
            <div
                ref={focusTrapRef}
                className="tp-dialog driver-terms-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                dir="rtl"
                onClick={event => event.stopPropagation()}
            >
                <h2 id={titleId} className="tp-dialog-title">תנאי השימוש ומדיניות הפרטיות</h2>
                <div className="driver-terms-body">
                    <h3>איזה מידע נשמר</h3>
                    <p>שם, מספר טלפון, מספר רישיון ומספר המונית שמסרת בהרשמה, והמיקום שלך בזמן שאתה במצב זמין באזור הנהג.</p>
                    <h3>לשם מה</h3>
                    <p>כדי לזהות אותך מול התחנה, להציע ולשייך לך נסיעות, ולחשב את עמלת התחנה על נסיעות שקיבלת.</p>
                    <h3>פרטי הנוסע</h3>
                    <p>פרטי הלקוח והכתובת המדויקת נמסרים לך לאחר אישור הנסיעה והסדרת העמלה, ומיועדים לביצוע הנסיעה בלבד.</p>
                    <h3>הודעות</h3>
                    <p>התחנה שולחת עדכונים תפעוליים והצעות נסיעה בוואטסאפ, בטלגרם ובאזור הנהג.</p>
                    <h3>הנוסח המלא</h3>
                    <p>זהו תקציר בלבד. את הנוסח המלא והמחייב של תקנון הנהגים ומדיניות הפרטיות אפשר לקבל מהתחנה.</p>
                </div>
                <button type="button" className="tp-cta" onClick={onClose}>הבנתי, חזרה לטופס</button>
            </div>
        </div>
    );
};

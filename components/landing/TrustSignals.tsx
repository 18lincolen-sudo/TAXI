import React from 'react';
import { CheckCircle2, Headphones, Map } from 'lucide-react';
import './Landing.css';

export const TrustSignals: React.FC = () => {
    return (
        <div className="landing-container">
            <div className="trust-grid">
                <div className="trust-item">
                    <div className="trust-icon"><CheckCircle2 size={24} /></div>
                    <span className="trust-text">מחיר קבוע - לא משתנה</span>
                </div>
                <div className="trust-item">
                    <div className="trust-icon"><Headphones size={24} /></div>
                    <span className="trust-text">מענה אנושי - תמיד</span>
                </div>
                <div className="trust-item">
                    <div className="trust-icon"><Map size={24} /></div>
                    <span className="trust-text">פריסה ארצית - בכל מקום</span>
                </div>
            </div>
        </div>
    );
};

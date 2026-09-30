import React from 'react';
import { Phone } from 'lucide-react';
import './Landing.css';

export const FloatingCTA: React.FC = () => {
    const phone = '054-9946953';
    const dialPhone = '0549946953';

    return (
        <div className="floating-cta-container print:hidden">
            <a href={`tel:${dialPhone}`} className="floating-cta">
                <Phone size={30} fill="currentColor" />
            </a>
            <div className="flex flex-col items-center gap-1">
                <span className="floating-cta-text shadow-lg">התקשר להזמנה 📞</span>
                <span className="text-[10px] bg-white/90 text-slate-900 px-2 py-0.5 rounded-full font-bold border border-slate-200">
                    מענה אנושי 24/7 | מחיר סופי מיד
                </span>
            </div>
        </div>
    );
};

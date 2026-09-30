import React, { useState, useEffect } from 'react';
import { X, Save, Clock } from 'lucide-react';
import './Landing.css';

export const ExitIntentPopup: React.FC = () => {
    const [isVisible, setIsVisible] = useState(false);
    const [hasShown, setHasShown] = useState(false);

    useEffect(() => {
        const handleMouseLeave = (e: MouseEvent) => {
            if (e.clientY < 0 && !hasShown) {
                setIsVisible(true);
                setHasShown(true);
            }
        };

        document.addEventListener('mouseleave', handleMouseLeave);
        return () => document.removeEventListener('mouseleave', handleMouseLeave);
    }, [hasShown]);

    const handleSaveContact = () => {
        // Generate vCard
        const vcard = "BEGIN:VCARD\n" +
            "VERSION:3.0\n" +
            "FN:מוניות מוניטיל - TAXIPRO\n" +
            "TEL;TYPE=CELL:0549946953\n" +
            "END:VCARD";
        const blob = new Blob([vcard], { type: "text/vcard" });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', 'TaxiPro.vcf');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setIsVisible(false);
    };

    if (!isVisible) return null;

    return (
        <div className="exit-overlay">
            <div className="exit-content animate-in zoom-in duration-300">
                <button
                    onClick={() => setIsVisible(false)}
                    className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
                >
                    <X size={24} />
                </button>

                <div className="w-20 h-20 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-6 text-yellow-600">
                    <Clock size={40} />
                </div>

                <h2 className="exit-title">רגע! לפני שאתה הולך...</h2>
                <p className="text-slate-500 mb-8 text-lg">
                    שמור את המספר שלנו עכשיו -<br />
                    <b>תודה לנו בנסיעה הבאה!</b> 👇
                </p>

                <div className="flex flex-col gap-3">
                    <button
                        onClick={handleSaveContact}
                        className="w-full py-4 bg-green-500 hover:bg-green-600 text-white rounded-2xl font-black text-xl flex items-center justify-center gap-3 shadow-xl transition-all active:scale-95"
                    >
                        <Save size={24} /> שמור איש קשר
                    </button>

                    <button
                        onClick={() => setIsVisible(false)}
                        className="w-full py-3 text-slate-400 font-bold hover:text-slate-600 transition"
                    >
                        אחזור אחר כך
                    </button>
                </div>
            </div>
        </div>
    );
};

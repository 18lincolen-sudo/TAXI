import React, { useState, useEffect } from 'react';
import { X, Sparkles, Sun, Moon, Sunrise } from 'lucide-react';

export const WelcomePopup: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [greeting, setGreeting] = useState('');
    const [icon, setIcon] = useState<React.ReactNode>(null);

    useEffect(() => {
        // Check if we've already shown the popup this session (or ever, depending on preference)
        const hasSeenPopup = sessionStorage.getItem('hasSeenWelcomePopup');

        if (!hasSeenPopup) {
            const hour = new Date().getHours();
            let currentGreeting = '';
            let currentIcon = null;

            if (hour >= 5 && hour < 12) {
                currentGreeting = 'בוקר טוב';
                currentIcon = <Sunrise className="text-yellow-400" size={32} />;
            } else if (hour >= 12 && hour < 18) {
                currentGreeting = 'צהריים טובים';
                currentIcon = <Sun className="text-yellow-400" size={32} />;
            } else {
                currentGreeting = 'ערב טוב';
                currentIcon = <Moon className="text-yellow-400" size={32} />;
            }

            setGreeting(currentGreeting);
            setIcon(currentIcon);

            // Small delay for entrance animation
            const timer = setTimeout(() => setIsOpen(true), 1500);
            return () => clearTimeout(timer);
        }
    }, []);

    const handleClose = () => {
        setIsOpen(false);
        sessionStorage.setItem('hasSeenWelcomePopup', 'true');
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center pointer-events-none p-4 sm:p-0">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-500 pointer-events-auto"
                onClick={handleClose}
            ></div>

            {/* Popup Content */}
            <div className="relative pointer-events-auto bg-[#111] border border-yellow-500/30 rounded-3xl p-8 max-w-sm w-full shadow-[0_0_50px_rgba(250,204,21,0.15)] animate-in slide-in-from-bottom-20 duration-500">
                <button
                    onClick={handleClose}
                    className="absolute top-4 left-4 text-gray-400 hover:text-white transition-colors"
                >
                    <X size={20} />
                </button>

                <div className="flex flex-col items-center text-center space-y-4">
                    <div className="w-16 h-16 bg-yellow-400/10 rounded-full flex items-center justify-center mb-2 animate-bounce">
                        {icon}
                    </div>

                    <h2 className="text-3xl font-black text-white">
                        {greeting}!
                    </h2>

                    <div className="w-12 h-1 bg-yellow-400 rounded-full"></div>

                    <p className="text-gray-300 leading-relaxed">
                        ברוכים הבאים ל-<span className="text-yellow-400 font-bold">Taxi Pro</span>.
                        <br />
                        מוכנים לחווית נסיעה ברמה אחרת?
                    </p>

                    <button
                        onClick={handleClose}
                        className="w-full mt-4 bg-yellow-400 hover:bg-yellow-300 text-black font-bold py-3 px-6 rounded-xl transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                        <Sparkles size={18} />
                        התחל חוויה
                    </button>
                </div>
            </div>
        </div>
    );
};

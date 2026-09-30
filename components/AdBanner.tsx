import React, { useState } from 'react';
import { X, ExternalLink } from 'lucide-react';

import { useLocation } from 'react-router-dom';

export const AdBanner: React.FC = () => {
    const [isVisible, setIsVisible] = useState(true);
    const location = useLocation();

    // Ad banner should only show on the landing page (root path)
    if (location.pathname !== '/') return null;

    if (!isVisible) return null;

    return (
        <div className="fixed bottom-0 left-0 right-0 z-50 p-2 md:p-0 animate-in slide-in-from-bottom-5 fade-in duration-700">
            <div className="max-w-4xl mx-auto bg-white/95 backdrop-blur-md shadow-[0_-8px_30px_rgba(0,0,0,0.12)] border border-slate-200 rounded-xl md:rounded-b-none md:rounded-t-xl overflow-hidden relative">
                <button
                    onClick={() => setIsVisible(false)}
                    className="absolute top-2 left-2 p-1 bg-slate-100 rounded-full text-gray-400 hover:text-gray-600 hover:bg-slate-200 transition z-20"
                >
                    <X size={14} />
                </button>

                <div className="flex flex-col md:flex-row items-center">
                    {/* Ad Label */}
                    <div className="hidden md:flex bg-yellow-400 text-slate-900 text-[10px] font-black px-2 py-8 writing-vertical rotate-180 items-center justify-center">
                        SPONSORED
                    </div>

                    {/* Ad Content Container */}
                    <div className="flex-1 p-3 md:p-4 flex items-center justify-between gap-4 w-full">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center text-white shadow-lg shrink-0">
                                <span className="font-bold text-xs">ADS</span>
                            </div>
                            <div>
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-0.5 md:hidden">Sponsored</p>
                                <h4 className="font-bold text-slate-800 text-sm md:text-base leading-tight">
                                    רוצים לפרסם כאן? <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">הגיעו לאלפי נהגים ואנשי מוניות!</span>
                                </h4>
                                <p className="text-xs text-gray-500 hidden md:block mt-1">חשיפה ממוקדת לקהל יעיל במחירים משתלמים.</p>
                            </div>
                        </div>

                        <a
                            href="#"
                            className="bg-slate-900 text-white px-5 py-2.5 rounded-lg text-sm font-bold shadow-lg shadow-slate-900/20 hover:bg-slate-800 transition whitespace-nowrap flex items-center gap-2"
                        >
                            פרסם עכשיו <ExternalLink size={14} />
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );
};

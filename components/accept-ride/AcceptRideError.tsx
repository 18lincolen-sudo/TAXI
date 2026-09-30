import React from 'react';
import { Lock, AlertTriangle } from 'lucide-react';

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
        <div className="text-center animate-in shake duration-300 w-full max-w-md mx-auto px-4">
            <div className={`w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center mx-auto mb-4 sm:mb-5 md:mb-6 ring-4 ${status === 'taken' ? 'bg-orange-500/20 ring-orange-500/10' : 'bg-red-500/20 ring-red-500/10'}`}>
                {status === 'taken' ? <Lock className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 text-orange-500" /> : <AlertTriangle className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 text-red-500" />}
            </div>
            <h2 className="text-lg sm:text-xl md:text-2xl font-black text-slate-900 mb-2">
                {status === 'taken' ? 'הנסיעה נתפסה' : 'שגיאה'}
            </h2>
            <p className="text-gray-500 text-sm sm:text-base md:text-lg mb-4 sm:mb-6 md:mb-8 leading-relaxed">
                {status === 'taken'
                    ? `ההזמנה נלקחה על ידי הנהג: ${takenDetails.by}`
                    : errorMessage}
            </p>

            <div className="bg-red-50 text-red-600 p-3 sm:p-4 md:p-5 rounded-xl font-bold mb-5 sm:mb-6 flex items-center gap-2 text-xs sm:text-sm md:text-base">
                <AlertTriangle size={18} />
                {status === 'taken' ? 'נסיעה זו כבר אינה זמינה' : 'אירעה שגיאה בטעינת הנסיעה'}
            </div>

            <button
                onClick={handleClose}
                className="w-full py-3 sm:py-4 md:py-5 bg-slate-900 text-white rounded-2xl font-bold text-sm sm:text-base md:text-lg hover:bg-slate-800 transition mb-3 flex items-center justify-center min-h-12 sm:min-h-14"
            >
                סגור חלון
            </button>

            <button
                onClick={handleClose}
                className="w-full py-2 sm:py-3 text-slate-500 font-bold hover:text-slate-800 transition text-xs sm:text-sm underline"
            >
                חזרה לדף הבית
            </button>
        </div>
    );
};

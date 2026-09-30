import React from 'react';
import { Smartphone, CreditCard, CheckCircle } from 'lucide-react';

interface PaymentMethodSelectorProps {
    paymentMethod: 'bit' | 'paybox' | 'paypal' | null;
    setPaymentMethod: (method: 'bit' | 'paybox' | 'paypal') => void;
}

export const PaymentMethodSelector: React.FC<PaymentMethodSelectorProps> = ({ paymentMethod, setPaymentMethod }) => {
    return (
        <div className="space-y-3 sm:space-y-4 w-full">
            <p className="text-xs sm:text-sm md:text-base font-bold text-slate-700 mr-2">בחר אמצעי תשלום:</p>

            <div className="grid grid-cols-1 gap-2 sm:gap-3 md:gap-4">
                <button
                    onClick={() => setPaymentMethod('bit')}
                    className={`p-3 sm:p-4 md:p-5 rounded-2xl border-2 transition-all flex items-center justify-between ${paymentMethod === 'bit' ? 'border-yellow-400 bg-yellow-50' : 'border-slate-100 bg-white hover:border-slate-200'}`}
                >
                    <div className="flex items-center gap-2 sm:gap-3 md:gap-4 flex-1">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 bg-yellow-100 rounded-xl flex items-center justify-center text-yellow-600 flex-shrink-0"><Smartphone size={20} /></div>
                        <div className="text-right flex-1">
                            <p className="font-extrabold text-xs sm:text-sm md:text-base text-slate-900">Bit / Paybox</p>
                            <p className="text-[9px] sm:text-[10px] md:text-xs text-slate-500">תשלום מהיר בנייד</p>
                        </div>
                    </div>
                    {paymentMethod === 'bit' && <CheckCircle size={18} className="text-yellow-600 flex-shrink-0" />}
                </button>

                <button
                    onClick={() => setPaymentMethod('paypal')}
                    className={`p-3 sm:p-4 md:p-5 rounded-2xl border-2 transition-all flex items-center justify-between ${paymentMethod === 'paypal' ? 'border-blue-400 bg-blue-50' : 'border-slate-100 bg-white hover:border-slate-200'}`}
                >
                    <div className="flex items-center gap-2 sm:gap-3 md:gap-4 flex-1">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600 flex-shrink-0"><CreditCard size={20} /></div>
                        <div className="text-right flex-1">
                            <p className="font-extrabold text-xs sm:text-sm md:text-base text-slate-900">פאיפל / כרטיס אשראי</p>
                            <p className="text-[9px] sm:text-[10px] md:text-xs text-slate-500">סליקה מאובטחת</p>
                        </div>
                    </div>
                    {paymentMethod === 'paypal' && <CheckCircle size={18} className="text-blue-600 flex-shrink-0" />}
                </button>
            </div>
        </div>
    );
};

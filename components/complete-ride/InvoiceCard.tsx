import React from 'react';
import { CheckCircle, Sparkles, ShieldCheck, Smartphone, Info } from 'lucide-react';

interface InvoiceCardProps {
    orderId: string | null;
    paymentMethod: 'bit' | 'paybox' | 'paypal' | null;
    financeData: any;
    onClose: () => void;
    onProfile: () => void;
}

export const InvoiceCard: React.FC<InvoiceCardProps> = ({ orderId, paymentMethod, financeData, onClose, onProfile }) => {
    return (
        <div className="animate-in zoom-in duration-500 max-w-md mx-auto px-4 w-full">
            <div className="text-center mb-4 sm:mb-6 md:mb-8">
                <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4 md:mb-6 shadow-lg shadow-green-200 relative flex-shrink-0">
                    <CheckCircle className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 text-green-600" />
                    <Sparkles className="absolute -top-2 -right-2 text-yellow-400 w-5 h-5 sm:w-6 sm:h-6 animate-pulse" />
                </div>
                <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 mb-1">תשלום התקבל!</h2>
                <p className="text-sm sm:text-base text-slate-500 font-medium">הנסיעה נסגרה והועברה לארכיון</p>
            </div>

            {/* Invoice Card */}
            <div className="bg-white rounded-[2rem] shadow-xl overflow-hidden border border-slate-100 relative">
                {/* Receipt Header */}
                <div className="bg-slate-900 text-white p-4 sm:p-6 md:p-8 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 sm:w-40 sm:h-40 bg-white/5 rounded-full -mr-12 sm:-mr-16 -mt-12 sm:-mt-16 pointer-events-none"></div>
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 relative z-10">
                        <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                                <ShieldCheck size={16} className="text-green-400 flex-shrink-0" />
                                <span className="text-xs font-bold uppercase tracking-widest text-slate-400">קבלה דיגיטלית</span>
                            </div>
                            <h3 className="text-xl sm:text-2xl font-black">הזמנה #{orderId}</h3>
                        </div>
                        <div className="text-left">
                            <div className="text-xs text-slate-400 font-bold mb-1">תאריך</div>
                            <div className="font-mono text-lg sm:text-xl">{new Date().toLocaleDateString('he-IL')}</div>
                        </div>
                    </div>
                </div>

                {/* Receipt Body */}
                <div className="p-4 sm:p-6 md:p-8">
                    {/* Route Summary */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 mb-5 sm:mb-6 md:mb-8 pb-5 sm:pb-6 md:pb-8 border-b border-slate-100">
                        <div className="w-12 h-12 sm:w-14 sm:h-14 bg-slate-50 rounded-full flex items-center justify-center flex-shrink-0">
                            <Smartphone className="text-slate-400" size={24} />
                        </div>
                        <div className="flex-1">
                            <p className="text-xs sm:text-sm text-slate-500 font-bold">אמצעי תשלום</p>
                            <p className="text-base sm:text-lg font-black text-slate-900">
                                {paymentMethod === 'bit' ? 'Bit / Paybox' : paymentMethod === 'paypal' ? 'PayPal' : 'תשלום דיגיטלי'}
                            </p>
                        </div>
                    </div>

                    {/* Financial Breakdown */}
                    <div className="space-y-2 sm:space-y-3 mb-5 sm:mb-6 md:mb-8">
                        <div className="flex justify-between items-center text-xs sm:text-sm text-slate-500">
                            <span className="font-medium">מחיר נסיעה ברוטו</span>
                            <span className="font-bold">₪{Number(financeData?.fullPrice || 0).toLocaleString('he-IL')}</span>
                        </div>
                        <div className="flex justify-between items-center text-xs sm:text-sm text-red-500 bg-red-50 p-2 sm:p-3 md:p-4 rounded-lg">
                            <span className="font-bold flex items-center gap-1"><Info size={14} /> עמלת תחנה (שולם)</span>
                            <span className="font-bold">- ₪{Number(financeData?.commission || 0).toLocaleString('he-IL')}</span>
                        </div>
                        <div className="h-px bg-slate-200 my-2"></div>
                        <div className="flex justify-between items-center text-slate-900 text-base sm:text-lg md:text-xl">
                            <span className="font-black">רווח נהג נקי</span>
                            <span className="font-black text-green-600">₪{Number(financeData?.driverProfit || 0).toLocaleString('he-IL')}</span>
                        </div>
                    </div>

                    <div className="mb-5 sm:mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-100">
                        <h4 className="font-black text-emerald-950 mb-3">סיכום מצטבר לנהג</h4>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between"><span>נסיעות שהושלמו</span><strong>{financeData?.totalRides ?? 0}</strong></div>
                            <div className="flex justify-between"><span>עמלות ששולמו במצטבר</span><strong>₪{Number(financeData?.totalCommission || 0).toLocaleString('he-IL')}</strong></div>
                            <div className="flex justify-between"><span>רווח נהג מצטבר</span><strong>₪{Number(financeData?.totalRevenue ?? financeData?.totalEarnings ?? 0).toLocaleString('he-IL')}</strong></div>
                        </div>
                    </div>

                    {/* Footer Note */}
                    <div className="bg-slate-50 p-3 sm:p-4 md:p-5 rounded-xl text-center">
                        <p className="text-xs text-slate-400 leading-relaxed">
                            מסמך זה מהווה אסמכתא שגרתית לתשלום עמלת תחנה. <br className="hidden sm:block" />
                            הנסיעה נרשמה במערכת {new Date().getFullYear()}.
                        </p>
                    </div>
                </div>
            </div>

            <div className="mt-6 sm:mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button onClick={onProfile} className="py-3 px-4 rounded-xl bg-blue-700 text-white font-bold hover:bg-blue-800 transition">לפרופיל ולנתונים שלי</button>
                <button
                    onClick={onClose}
                    className="py-3 px-4 rounded-xl bg-slate-100 text-slate-600 text-xs sm:text-sm font-bold hover:bg-slate-200 transition"
                >
                    סגור חלון
                </button>
            </div>
        </div>
    );
};

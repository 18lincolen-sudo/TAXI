import React from 'react';

interface FinanceSummaryProps {
    financeData: any;
}

export const FinanceSummary: React.FC<FinanceSummaryProps> = ({ financeData }) => {
    return (
        <div className="bg-slate-900 text-white p-4 sm:p-6 md:p-8 rounded-[2rem] shadow-lg mb-6 sm:mb-8 md:mb-10 relative overflow-hidden w-full">
            <div className="absolute top-0 right-0 w-24 h-24 sm:w-32 sm:h-32 bg-white/5 rounded-full -mr-12 sm:-mr-16 -mt-12 sm:-mt-16"></div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-4 sm:mb-6 gap-4">
                <div className="flex-1">
                    <p className="text-slate-400 text-xs sm:text-sm font-bold uppercase tracking-widest mb-1">רווח משוער</p>
                    <h3 className="text-2xl sm:text-3xl md:text-4xl font-black break-words">₪{Math.round(financeData?.driverProfit || 0)}</h3>
                </div>
                <div className="text-left w-full sm:w-auto">
                    <p className="text-slate-400 text-[10px] sm:text-xs font-bold uppercase tracking-wide">מחיר מלא</p>
                    <p className="text-base sm:text-lg md:text-xl font-bold">₪{financeData?.fullPrice || 0}</p>
                </div>
            </div>
            <div className="pt-3 sm:pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4">
                <span className="text-xs sm:text-sm md:text-base font-bold text-yellow-400">עמלה לתשלום כעת:</span>
                <span className="text-lg sm:text-xl md:text-2xl font-black text-yellow-400 break-words">₪{Math.round(financeData?.commission || 0)}</span>
            </div>
        </div>
    );
};

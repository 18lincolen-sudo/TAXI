import React from 'react';
import { Zap, DollarSign, ShieldCheck } from 'lucide-react';

interface SystemHealthProps {
    currentView: { revenue: number; orders: number; commission: number; chartData: any[] };
    bridgeStatus?: { online: boolean; last_heartbeat?: string };
}

export const SystemHealth: React.FC<SystemHealthProps> = ({ currentView, bridgeStatus }) => {
    const isExplicitOffline = bridgeStatus && bridgeStatus.online === false;
    const isOnline = bridgeStatus && bridgeStatus.online === true;

    return (
        <div className="bg-slate-50 p-4 sm:p-6 md:p-8 rounded-[2rem] md:rounded-3xl shadow-lg border border-slate-100 text-slate-900 flex flex-col justify-between h-full relative overflow-hidden group w-full">
            {/* Background Glow */}
            <div className="absolute -top-12 sm:-top-24 -left-12 sm:-left-24 w-32 sm:w-48 h-32 sm:h-48 bg-indigo-500/10 blur-[60px] sm:blur-[80px] group-hover:bg-indigo-500/20 transition-all duration-700"></div>

            <div className="relative z-10">
                <h3 className="text-lg sm:text-xl md:text-2xl font-black mb-1 tracking-tight">ביצועי מערכת</h3>
                <p className="text-slate-500 text-xs sm:text-sm md:text-base mb-6 sm:mb-8 md:mb-10 font-medium">נתוני אופטימיזציה בזמן אמת</p>

                <div className="space-y-3 sm:space-y-4 md:space-y-6">
                    <div className="metric-card">
                        <div className="w-full sm:flex-1">
                            <p className="metric-label">ממוצע הזמנות / יום</p>
                            <p className="metric-value text-slate-900">
                                {currentView.chartData.length > 0
                                    ? (currentView.chartData.reduce((a, b: any) => a + b.count, 0) / currentView.chartData.length).toFixed(1)
                                    : '0.0'}
                            </p>
                        </div>
                        <div className="metric-card-icon bg-indigo-500/10 text-indigo-600"><Zap size={22} className="md:scale-125" /></div>
                    </div>

                    <div className="metric-card">
                        <div className="w-full sm:flex-1">
                            <p className="metric-label">הכנסה נטו לצי</p>
                            <p className="metric-value text-emerald-600">
                                {((currentView.revenue || 0) - (currentView.commission || 0)).toLocaleString()} ₪
                            </p>
                        </div>
                        <div className="metric-card-icon bg-emerald-500/10 text-emerald-600"><DollarSign size={22} className="md:scale-125" /></div>
                    </div>

                    <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 p-5 sm:p-6 md:p-8 rounded-2xl md:rounded-3xl shadow-xl relative overflow-hidden group/card items-center flex flex-col sm:flex-row justify-between gap-4">
                        <div className="relative z-10 w-full">
                            <p className="text-indigo-200 text-[10px] sm:text-xs md:text-sm font-black uppercase tracking-wider md:tracking-[0.2em] mb-2 sm:mb-3">רווח תחנה צפוי</p>
                            <h4 className="text-3xl sm:text-4xl md:text-5xl font-black text-white mb-3 sm:mb-4">{(currentView.commission || 0).toLocaleString()} ₪</h4>
                            <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                                <div
                                    className="bg-white h-full transition-all duration-1000 shadow-[0_0_10px_#fff]"
                                    style={{ width: `${Math.min(100, (currentView.commission / (currentView.revenue || 1)) * 100 * 5)}%` }}
                                ></div>
                            </div>
                        </div>
                        <ShieldCheck className="absolute sm:static -bottom-4 -right-4 sm:bottom-0 sm:right-0 text-white/10 sm:text-white/20 group-hover/card:scale-110 group-hover/card:rotate-6 transition-all duration-700 w-24 h-24 sm:w-32 sm:h-32 md:w-40 md:h-40 flex-shrink-0" />
                    </div>
                </div>
            </div>

            <div className="mt-8 sm:mt-10 md:mt-12 pt-6 sm:pt-8 border-t border-slate-200 relative z-10">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
                    <div className="w-full">
                        <p className="text-[10px] sm:text-xs md:text-sm text-slate-500 font-black mb-2 uppercase tracking-widest">סטטוס תשתית ענן</p>
                        <div className="flex items-center gap-2 sm:gap-3">
                            <div className={`w-3 h-3 rounded-full ${
                                isExplicitOffline
                                    ? 'bg-red-500 shadow-[0_0_10px_#ef4444]'
                                    : isOnline
                                        ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]'
                                        : 'bg-amber-400 shadow-[0_0_10px_#fbbf24]'
                            } animate-pulse flex-shrink-0`}></div>
                            <span className="text-xs sm:text-sm md:text-base font-black text-slate-700 uppercase tracking-tight">
                                {isExplicitOffline
                                    ? 'תקלת סנכרון פעילה'
                                    : isOnline
                                        ? 'מחובר ואופרטיבי'
                                        : 'סטטוס לא מדווח (ללא ניטור)'}
                            </span>
                        </div>
                    </div>
                    {bridgeStatus?.last_heartbeat && (
                        <div className="text-[9px] sm:text-[10px] md:text-xs font-bold text-slate-600 bg-slate-100/80 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-slate-200 flex-shrink-0">
                            Last DB Sync: {new Date(bridgeStatus.last_heartbeat).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

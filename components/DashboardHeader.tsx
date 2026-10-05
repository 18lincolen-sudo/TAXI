import React from 'react';
import { RefreshCw, Plus, Clipboard as ClipboardIcon } from 'lucide-react';
import { ServerStatusWidget } from './ServerStatusWidget';
import { SystemStatusIndicator } from './SystemStatusIndicator';

interface DashboardHeaderProps {
    statsPeriod: 'today' | 'weekly' | 'monthly';
    setStatsPeriod: (period: 'today' | 'weekly' | 'monthly') => void;
    settings: any;
    handleDailyReport: () => void;
    handleRefresh: () => void;
    isLoading: boolean;
    setIsCreateOrderModalOpen: (open: boolean) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
    statsPeriod,
    setStatsPeriod,
    settings,
    handleDailyReport,
    handleRefresh,
    isLoading,
    setIsCreateOrderModalOpen
}) => {
    return (
        <header className="grid gap-4 mb-6 min-w-0">
            <div className="order-2 flex flex-wrap items-center justify-between gap-3 w-full sm:order-none">
                <div className="flex flex-wrap gap-2 rounded-2xl p-2 border border-slate-200 bg-slate-50 shadow-sm min-w-0">
                    {(['today', 'weekly', 'monthly'] as const).map(p => (
                        <button
                            key={p}
                            onClick={() => setStatsPeriod(p)}
                            className={`tab-pill ${statsPeriod === p ? 'tab-pill-active' : ''}`}
                        >
                            {p === 'today' ? 'היום' : p === 'weekly' ? 'שבועי' : 'חודשי'}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 justify-end">
                    <SystemStatusIndicator />
                    <div className="hidden md:block"><ServerStatusWidget serverSpot={settings.serverSpot || settings['SERVER_SPOT']} /></div>
                    <div className="md:hidden"><ServerStatusWidget serverSpot={settings.serverSpot || settings['SERVER_SPOT']} compact={true} /></div>

<button onClick={handleDailyReport} className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-yellow-100 text-slate-900 hover:bg-yellow-200 transition shadow-sm border border-yellow-200 font-black text-sm" title="דוח יומי">
                    <ClipboardIcon size={20} />
                    <span>דוח יומי</span>
                </button>

                <button
                    onClick={handleRefresh}
                    disabled={isLoading}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition border border-slate-200 shadow-sm disabled:opacity-50 font-black text-sm"
                    title="רענון נתונים"
                >
                    <RefreshCw size={22} className={isLoading ? 'animate-spin' : 'transition-transform duration-500'} />
                    <span>רענון</span>
                    </button>

                    <button onClick={() => setIsCreateOrderModalOpen(true)} className="btn-accent w-full sm:w-auto text-slate-900 px-6 py-3 text-base">
                        <Plus size={20} /> <span>הזמנה חדשה</span>
                    </button>
                </div>
            </div>

            <div className="dashboard-panel order-1 flex flex-col sm:flex-row sm:items-center gap-5 w-full min-w-0 sm:order-none">
                <div className="w-16 h-16 bg-primary-600/10 rounded-[1.5rem] flex items-center justify-center text-primary-700 font-black text-3xl shadow-lg shadow-primary-500/10 rotate-3 shrink-0">TX</div>
                <div className="min-w-0">
                    <h1 className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight">ניהול תחנה</h1>
                    <p className="text-slate-500 text-sm md:text-base font-medium leading-tight mt-1">לוח בקרה אופרטיבי • {new Date().toLocaleDateString('he-IL')}</p>
                </div>
            </div>
        </header>
    );
};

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
    onCreateOrder?: () => void;
    onRefresh?: () => void;
    isLiveConnected?: boolean;
    liveStatusDetail?: string | null;
    lastRefreshTime?: Date | null;
    canEnableNotifications?: boolean;
    onEnableNotifications?: () => void;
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
                    <ServerStatusWidget serverSpot={settings.serverSpot || settings['SERVER_SPOT']} />

<button onClick={handleDailyReport} className="inline-flex min-h-10 items-center gap-2 px-4 py-2.5 rounded-md bg-gold-500/10 text-slate-900 hover:bg-gold-500/20 transition border border-gold-500/30 font-semibold text-sm" title="דוח יומי">
                    <ClipboardIcon size={20} />
                    <span>דוח יומי</span>
                </button>

                <button
                    onClick={handleRefresh}
                    disabled={isLoading}
                    className="inline-flex min-h-10 items-center gap-2 px-4 py-2.5 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 transition border border-slate-200 disabled:opacity-50 font-medium text-sm"
                    title="רענון נתונים"
                >
                    <RefreshCw size={22} className={isLoading ? 'animate-spin' : 'transition-transform duration-500'} />
                    <span>רענון</span>
                    </button>

                    <button onClick={() => setIsCreateOrderModalOpen(true)} className="btn-accent min-h-11 w-full sm:w-auto text-slate-900 px-5 py-2.5 text-sm rounded-md">
                        <Plus size={20} /> <span>הזמנה חדשה</span>
                    </button>
                </div>
            </div>

            <div className="dashboard-panel order-1 flex flex-col sm:flex-row sm:items-center gap-5 w-full min-w-0 sm:order-none">
                <div className="w-12 h-12 bg-gold-500 rounded-md flex items-center justify-center text-midnight-950 font-semibold text-xl shrink-0">TX</div>
                <div className="min-w-0">
                    <h1 className="text-[28px] md:text-[32px] font-bold text-slate-900 tracking-tight">ניהול תחנה</h1>
                    <p className="text-slate-500 text-[13px] font-normal leading-tight mt-1">לוח בקרה אופרטיבי • {new Date().toLocaleDateString('he-IL')}</p>
                </div>
            </div>
        </header>
    );
};

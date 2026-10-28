import React from 'react';
import { DollarSign, Calendar, CheckCircle, XCircle } from 'lucide-react';
import { StatCard, StatCardSkeleton } from './StatCard';
import { DashboardStats } from '../types';

interface StatsCardsProps {
    stats: DashboardStats | null;
    currentView: { revenue: number; orders: number; commission: number; chartData: any[] };
    statsPeriod: 'today' | 'weekly' | 'monthly';
    onOpenOrders?: (status?: string) => void;
}

export const StatsCards: React.FC<StatsCardsProps> = ({ stats, currentView, statsPeriod, onOpenOrders }) => {
    if (!stats || !currentView) {
        return (
            <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <StatCardSkeleton /><StatCardSkeleton /><StatCardSkeleton /><StatCardSkeleton />
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
                title={statsPeriod === 'today' ? "מחזור היום" : statsPeriod === 'weekly' ? "מחזור שבועי" : "מחזור חודשי"}
                value={`₪${(currentView.revenue || 0).toLocaleString()}`}
                subValue={`צפי עמלה: ₪${(currentView.commission || 0).toLocaleString()}`}
                icon={DollarSign}
                colorClass="text-emerald-400"
                iconBgClass="bg-emerald-500/10"
                onClick={() => onOpenOrders?.()}
                ariaLabel="פתיחת רשימת ההזמנות"
            />
            <StatCard
                title={statsPeriod === 'today' ? "הזמנות היום" : statsPeriod === 'weekly' ? "הזמנות שבועיות" : "הזמנות חודשיות"}
                value={currentView.orders || 0}
                icon={Calendar}
                colorClass="text-indigo-400"
                iconBgClass="bg-indigo-500/10"
                onClick={() => onOpenOrders?.()}
                ariaLabel={`פתיחת ההזמנות לתקופה ${statsPeriod}`}
            />
            <StatCard title="נסיעות שהושלמו" value={stats.completedCount} icon={CheckCircle} colorClass="text-blue-400" iconBgClass="bg-blue-500/10" onClick={() => onOpenOrders?.('completed')} ariaLabel="הצגת נסיעות שהושלמו" />
            <StatCard title="נסיעות שבוטלו" value={stats.cancelledCount} icon={XCircle} colorClass="text-red-400" iconBgClass="bg-red-500/10" onClick={() => onOpenOrders?.('cancelled')} ariaLabel="הצגת נסיעות שבוטלו" />
        </div>
    );
};

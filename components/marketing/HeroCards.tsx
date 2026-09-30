import React from 'react';
import { Phone, CheckCircle, DollarSign, UserCheck } from 'lucide-react';

interface HeroMetrics {
    calls: { value: number };
    conversion: { value: number };
    cpc: { value: number };
    returning: { value: number; vipCount: number };
}

interface HeroCardsProps {
    metrics: HeroMetrics;
}

export const HeroCards: React.FC<HeroCardsProps> = ({ metrics }) => {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 md:gap-4">
            <div className="metric-card">
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                    <div className="metric-card-icon bg-blue-100 text-blue-600">
                        <Phone size={18} />
                    </div>
                    <h3 className="metric-label text-gray-500">שיחות</h3>
                </div>
                <p className="metric-value text-slate-800">{metrics.calls.value}</p>
            </div>

            <div className="metric-card">
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                    <div className="metric-card-icon bg-green-100 text-green-600">
                        <CheckCircle size={18} />
                    </div>
                    <h3 className="metric-label text-gray-500">שיעור המרה</h3>
                </div>
                <p className={`metric-value font-bold ${metrics.conversion.value >= 60 ? 'text-green-600' : 'text-red-600'}`}>
                    {metrics.conversion.value}%
                </p>
            </div>

            <div className="metric-card">
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                    <div className="metric-card-icon bg-yellow-100 text-yellow-600">
                        <DollarSign size={18} />
                    </div>
                    <h3 className="metric-label text-gray-500">עלות לשיחה (CPC)</h3>
                </div>
                <p className={`metric-value font-bold ${metrics.cpc.value <= 15 ? 'text-green-600' : 'text-red-600'}`}>
                    ₪{metrics.cpc.value}
                </p>
            </div>

            <div className="metric-card">
                <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                    <div className="metric-card-icon bg-purple-100 text-purple-600">
                        <UserCheck size={18} />
                    </div>
                    <h3 className="metric-label text-gray-500">לקוחות חוזרים</h3>
                </div>
                <p className="metric-value text-slate-800">{metrics.returning.value}%</p>
                <p className="text-[8px] sm:text-xs text-slate-400 font-medium bg-slate-100 inline-block px-1.5 sm:px-2 py-0.5 rounded-full mt-1">
                    VIP: {metrics.returning.vipCount}
                </p>
            </div>
        </div>
    );
};

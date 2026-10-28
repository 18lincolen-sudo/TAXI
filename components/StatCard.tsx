import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

export const StatCardSkeleton = () => (
    <div className="bg-midnight-800 border border-white/10 rounded-lg p-5 animate-pulse">
        <div className="flex items-center justify-between mb-5">
            <div className="w-24 h-3 rounded bg-white/5"></div>
            <div className="w-8 h-8 rounded-md bg-white/5"></div>
        </div>
        <div className="h-8 w-28 rounded bg-white/5"></div>
        <div className="h-3 w-32 rounded bg-white/5 mt-3"></div>
    </div>
);

interface StatCardProps {
    title: string;
    value: string | number;
    icon: React.ElementType;
    colorClass?: string;
    iconBgClass?: string;
    trend?: number;
    subtitle?: string;
    subValue?: string | number;
    onClick?: () => void;
    ariaLabel?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
    title,
    value,
    icon: Icon,
    colorClass = 'text-blue-400',
    iconBgClass = 'bg-blue-500/15',
    trend,
    subtitle,
    subValue,
    onClick,
    ariaLabel
}) => {
    const content = (
        <>
        <div className="flex items-start justify-between gap-3">
            <div>
                <p className="text-slate-400 text-xs font-medium mb-2">{title}</p>
                <h3 className="text-2xl sm:text-3xl font-bold text-white leading-tight">{value}</h3>
            </div>
            <div className={`shrink-0 rounded-md p-2 ${iconBgClass} ${colorClass}`} aria-hidden="true">
                <Icon size={20} />
            </div>
        </div>
        {(trend !== undefined || subValue || subtitle) && (
            <div className="flex items-center gap-2 mt-3 text-xs text-slate-400">
                {trend !== undefined && (
                    <span className={`inline-flex items-center gap-1 font-medium ${trend > 0 ? 'text-success' : trend < 0 ? 'text-danger' : 'text-slate-400'}`}>
                        {trend > 0 ? <TrendingUp size={14} /> : trend < 0 ? <TrendingDown size={14} /> : <Minus size={14} />}
                        {Math.abs(trend)}%
                    </span>
                )}
                {subValue && <span className="font-medium">{subValue}</span>}
                {subtitle && <span>{subtitle}</span>}
            </div>
        )}
        </>
    );

    const className = `bg-midnight-800 border border-white/10 rounded-lg p-5 flex min-h-[132px] flex-col justify-between transition-colors duration-200 hover:border-white/15 ${onClick ? 'w-full text-right hover:bg-midnight-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500' : ''}`;

    return onClick ? (
        <button type="button" onClick={onClick} aria-label={ariaLabel || title} className={className}>
            {content}
        </button>
    ) : (
        <div className={className}>{content}</div>
    );
};

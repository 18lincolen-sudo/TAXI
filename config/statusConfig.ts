/**
 * Unified status labels and semantic colors for the TAXIPRO design system.
 * Centralized status system for consistent UX across all screens.
 */

export interface StatusConfigEntry {
    label: string;
    color: string;        // Tailwind text color
    bgColor: string;      // Tailwind background color
    borderColor: string;  // Tailwind border color
    dotColor: string;     // Tailwind dot/indicator color
    pulse: boolean;       // Whether the indicator should pulse
    icon: string;         // Description for icon selection
}

export const STATUS_CONFIG: Record<string, StatusConfigEntry> = {
    pending: {
        label: 'ממתין לנהג',
        color: 'text-amber-600',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        pulse: true,
        icon: 'clock',
    },
    broadcasted: {
        label: 'שודרה לנהגים',
        color: 'text-amber-600',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        pulse: false,
        icon: 'radio',
    },
    assigned: {
        label: 'משויך לנהג',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'user-check',
    },
    arrived: {
        label: 'הנהג הגיע',
        color: 'text-amber-600',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        pulse: false,
        icon: 'map-pin',
    },
    confirmed: {
        label: 'שוריין לנהג',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'user-check',
    },
    on_route: {
        label: 'בדרך',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
    },
    in_progress: {
        label: 'בנסיעה',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
    },
    completed: {
        label: 'הושלם',
        color: 'text-emerald-600',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200',
        dotColor: 'bg-emerald-500',
        pulse: false,
        icon: 'check-circle',
    },
    waiting_approval: {
        label: 'ממתין לאישור תשלום',
        color: 'text-orange-600',
        bgColor: 'bg-orange-50',
        borderColor: 'border-orange-200',
        dotColor: 'bg-orange-500',
        pulse: true,
        icon: 'loader',
    },
    driver_en_route: {
        label: 'הנהג בדרך',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
    },
    passenger_picked_up: {
        label: 'הנוסע נאסף',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'car',
    },
    failed: {
        label: 'נכשלה',
        color: 'text-red-600',
        bgColor: 'bg-red-50',
        borderColor: 'border-red-200',
        dotColor: 'bg-red-500',
        pulse: false,
        icon: 'x-circle',
    },
    expired: {
        label: 'פג תוקף',
        color: 'text-slate-600',
        bgColor: 'bg-slate-50',
        borderColor: 'border-slate-200',
        dotColor: 'bg-slate-400',
        pulse: false,
        icon: 'clock',
    },
    cancelled: {
        label: 'בוטל',
        color: 'text-red-600',
        bgColor: 'bg-red-50',
        borderColor: 'border-red-200',
        dotColor: 'bg-red-500',
        pulse: false,
        icon: 'x-circle',
    },
    paid: {
        label: 'שולם',
        color: 'text-emerald-600',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200',
        dotColor: 'bg-emerald-500',
        pulse: false,
        icon: 'dollar-sign',
    },
};

/**
 * Get status config with fallback for unknown statuses
 */
export function getStatusConfig(status: string): StatusConfigEntry {
    const normalized = status?.toLowerCase()?.trim() || '';
    return STATUS_CONFIG[normalized] || {
        label: status ? status.replace(/[_-]+/g, ' ') : 'לא ידוע',
        color: 'text-slate-600',
        bgColor: 'bg-slate-50',
        borderColor: 'border-slate-200',
        dotColor: 'bg-slate-400',
        pulse: false,
        icon: 'help-circle',
    };
}

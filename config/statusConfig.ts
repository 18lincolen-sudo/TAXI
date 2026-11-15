/**
 * Unified status labels and semantic colors for the TAXIPRO design system.
 * Centralized status system for consistent UX across all screens.
 */

export type StatusTone = 'warning' | 'info' | 'success' | 'danger' | 'neutral';

export interface StatusConfigEntry {
    label: string;
    color: string;        // Tailwind text color
    bgColor: string;      // Tailwind background color
    borderColor: string;  // Tailwind border color
    dotColor: string;     // Tailwind dot/indicator color
    pulse: boolean;       // Whether the indicator should pulse
    icon: string;         // Description for icon selection
    tone: StatusTone;     // Semantic tone; use this (not the Tailwind classes) for themed badges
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
        tone: 'warning',
    },
    broadcasted: {
        label: 'שודרה לנהגים',
        color: 'text-amber-600',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        pulse: false,
        icon: 'radio',
        tone: 'warning',
    },
    assigned: {
        label: 'משויך לנהג',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'user-check',
        tone: 'info',
    },
    arrived: {
        label: 'הנהג הגיע',
        color: 'text-amber-600',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200',
        dotColor: 'bg-amber-500',
        pulse: false,
        icon: 'map-pin',
        tone: 'warning',
    },
    confirmed: {
        label: 'שוריין לנהג',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'user-check',
        tone: 'info',
    },
    on_route: {
        label: 'בדרך',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
        tone: 'info',
    },
    in_progress: {
        label: 'בנסיעה',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
        tone: 'info',
    },
    completed: {
        label: 'הושלם',
        color: 'text-emerald-600',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200',
        dotColor: 'bg-emerald-500',
        pulse: false,
        icon: 'check-circle',
        tone: 'success',
    },
    waiting_approval: {
        label: 'ממתין לאישור תשלום',
        color: 'text-orange-600',
        bgColor: 'bg-orange-50',
        borderColor: 'border-orange-200',
        dotColor: 'bg-orange-500',
        pulse: true,
        icon: 'loader',
        tone: 'warning',
    },
    driver_en_route: {
        label: 'הנהג בדרך',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'navigation',
        tone: 'info',
    },
    passenger_picked_up: {
        label: 'הנוסע נאסף',
        color: 'text-info-700',
        bgColor: 'bg-info-50',
        borderColor: 'border-info-200',
        dotColor: 'bg-info-500',
        pulse: false,
        icon: 'car',
        tone: 'info',
    },
    failed: {
        label: 'נכשלה',
        color: 'text-red-600',
        bgColor: 'bg-red-50',
        borderColor: 'border-red-200',
        dotColor: 'bg-red-500',
        pulse: false,
        icon: 'x-circle',
        tone: 'danger',
    },
    expired: {
        label: 'פג תוקף',
        color: 'text-slate-600',
        bgColor: 'bg-slate-50',
        borderColor: 'border-slate-200',
        dotColor: 'bg-slate-400',
        pulse: false,
        icon: 'clock',
        tone: 'neutral',
    },
    cancelled: {
        label: 'בוטל',
        color: 'text-red-600',
        bgColor: 'bg-red-50',
        borderColor: 'border-red-200',
        dotColor: 'bg-red-500',
        pulse: false,
        icon: 'x-circle',
        tone: 'danger',
    },
    paid: {
        label: 'שולם',
        color: 'text-emerald-600',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200',
        dotColor: 'bg-emerald-500',
        pulse: false,
        icon: 'dollar-sign',
        tone: 'success',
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
        tone: 'neutral',
    };
}

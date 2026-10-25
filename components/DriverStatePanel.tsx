import React, { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

type DriverStateTone = 'success' | 'info' | 'warning' | 'danger' | 'loading';
type StateIcon = React.ElementType<{ size?: string | number; className?: string; strokeWidth?: string | number }>;

interface DriverStatePanelProps {
    icon: StateIcon;
    title: string;
    description: ReactNode;
    tone?: DriverStateTone;
    children?: ReactNode;
    className?: string;
}

export const DriverStatePanel: React.FC<DriverStatePanelProps> = ({
    icon: Icon,
    title,
    description,
    tone = 'info',
    children,
    className = '',
}) => {
    const reduceMotion = useReducedMotion();

    return (
        <motion.section
            className={`driver-state-card driver-state-${tone} ${className}`}
            initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: 'easeOut' }}
            role={tone === 'danger' ? 'alert' : 'status'}
            aria-live={tone === 'danger' ? 'assertive' : 'polite'}
            aria-busy={tone === 'loading'}
        >
            <motion.span
                className="driver-state-icon-wrap"
                aria-hidden="true"
                animate={reduceMotion ? undefined : { y: [0, -3, 0] }}
                transition={reduceMotion ? undefined : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            >
                <span className="driver-state-icon-ring" />
                <Icon className="driver-state-icon" size={30} strokeWidth={1.8} />
            </motion.span>
            <h2 className="driver-state-title">{title}</h2>
            <div className="driver-state-description">{description}</div>
            {children && <div className="driver-state-actions">{children}</div>}
        </motion.section>
    );
};

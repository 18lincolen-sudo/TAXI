import React, { createContext, useContext } from 'react';
import { Moon, Sun } from 'lucide-react';

interface DriverThemeValue {
    isDark: boolean;
    toggle: () => void;
}

const DriverThemeContext = createContext<DriverThemeValue | null>(null);

/** Provided once by DriverApp so screens can place the toggle where it fits. */
export const DriverThemeProvider: React.FC<React.PropsWithChildren<DriverThemeValue>> = ({ isDark, toggle, children }) => (
    <DriverThemeContext.Provider value={{ isDark, toggle }}>{children}</DriverThemeContext.Provider>
);

interface DriverThemeToggleProps {
    isDark?: boolean;
    onToggle?: () => void;
    /** `inline` sits in the page flow; `floating` is the legacy fixed corner pill. */
    variant?: 'inline' | 'floating';
}

/**
 * Light/dark switch. It lives on the login screen and in the profile tab only:
 * as a floating pill it covered the corner of every ride and payment screen.
 */
export const DriverThemeToggle: React.FC<DriverThemeToggleProps> = ({ isDark, onToggle, variant = 'inline' }) => {
    const context = useContext(DriverThemeContext);
    const dark = isDark ?? context?.isDark ?? true;
    const handleToggle = onToggle ?? context?.toggle;
    if (!handleToggle) return null;

    return (
        <button
            type="button"
            onClick={handleToggle}
            className={`driver-theme-toggle ${variant === 'inline' ? 'driver-theme-toggle--inline' : ''}`}
            aria-label={dark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
            aria-pressed={!dark}
        >
            <span className="driver-theme-toggle-icon" aria-hidden="true">
                {dark ? <Moon size={16} /> : <Sun size={16} />}
            </span>
            <span className="driver-theme-toggle-label">{dark ? 'תצוגה כהה' : 'תצוגה בהירה'}</span>
        </button>
    );
};

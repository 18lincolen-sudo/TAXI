import React from 'react';
import { Moon, Sun } from 'lucide-react';

interface DriverThemeToggleProps {
    isDark: boolean;
    onToggle: () => void;
}

export const DriverThemeToggle: React.FC<DriverThemeToggleProps> = ({ isDark, onToggle }) => (
    <button
        type="button"
        onClick={onToggle}
        className="driver-theme-toggle"
        aria-label={isDark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
        aria-pressed={!isDark}
        title={isDark ? 'מצב בהיר' : 'מצב כהה'}
    >
        <span className="driver-theme-toggle-icon" aria-hidden="true">
            {isDark ? <Moon size={16} /> : <Sun size={16} />}
        </span>
        <span className="driver-theme-toggle-label">{isDark ? 'כהה' : 'בהיר'}</span>
    </button>
);

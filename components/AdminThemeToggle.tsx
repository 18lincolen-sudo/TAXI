import React from 'react';
import { Moon, Sun } from 'lucide-react';

interface AdminThemeToggleProps {
  isDark: boolean;
}

export const AdminThemeToggle: React.FC<AdminThemeToggleProps & { onToggle: () => void }> = ({ isDark, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="admin-theme-toggle"
    aria-label={isDark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
    aria-pressed={!isDark}
    title={isDark ? 'מצב בהיר' : 'מצב כהה'}
  >
    {isDark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    <span>{isDark ? 'מצב בהיר' : 'מצב כהה'}</span>
  </button>
);

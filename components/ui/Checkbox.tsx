import React, { ReactNode } from 'react';
import { Check } from 'lucide-react';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  icon?: ReactNode;
  color?: 'emerald' | 'indigo' | 'blue' | 'rose' | 'amber' | 'purple';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  disabled?: boolean;
}

const colorClasses = {
  emerald: {
    bg: 'bg-emerald-600',
    border: 'border-emerald-600',
    unchecked: 'border-slate-500',
    checked: 'bg-emerald-600 border-emerald-600 shadow-md shadow-emerald-200'
  },
  indigo: {
    bg: 'bg-indigo-600',
    border: 'border-indigo-600',
    unchecked: 'border-slate-500',
    checked: 'bg-indigo-600 border-indigo-600 shadow-md shadow-indigo-200'
  },
  blue: {
    bg: 'bg-blue-500',
    border: 'border-blue-500',
    unchecked: 'border-blue-300',
    checked: 'bg-blue-500 border-blue-500 shadow-md shadow-blue-200'
  },
  rose: {
    bg: 'bg-rose-500',
    border: 'border-rose-500',
    unchecked: 'border-rose-300',
    checked: 'bg-rose-500 border-rose-500 shadow-md shadow-rose-200'
  },
  amber: {
    bg: 'bg-amber-500',
    border: 'border-amber-500',
    unchecked: 'border-amber-300',
    checked: 'bg-amber-500 border-amber-500 shadow-md shadow-amber-200'
  },
  purple: {
    bg: 'bg-purple-500',
    border: 'border-purple-500',
    unchecked: 'border-purple-300',
    checked: 'bg-purple-500 border-purple-500 shadow-md shadow-purple-200'
  }
};

const sizeClasses = {
  sm: { box: 'w-5 h-5 border-1.5', icon: 12 },
  md: { box: 'w-7 h-7 border-2', icon: 16 },
  lg: { box: 'w-9 h-9 border-2', icon: 20 }
};

/**
 * Custom Checkbox Component with proper state management
 * Provides visual feedback with full background fill when checked
 * 
 * Usage:
 * <Checkbox 
 *   checked={isSelected}
 *   onChange={setIsSelected}
 *   label="Select this option"
 *   icon={<Icon size={16} />}
 *   color="emerald"
 *   size="md"
 * />
 */
export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  icon,
  color = 'emerald',
  size = 'md',
  className = '',
  disabled = false
}) => {
  const colors = colorClasses[color];
  const sizeConfig = sizeClasses[size];
  const checkboxSize = sizeConfig.box;
  const iconSize = sizeConfig.icon;

  return (
    <label className={`flex items-center gap-3 cursor-pointer select-none transition-opacity ${
      disabled ? 'opacity-50 cursor-not-allowed' : ''
    } ${className}`}>
      {/* Hidden native checkbox for accessibility */}
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => !disabled && onChange(e.target.checked)}
        disabled={disabled}
        className="sr-only peer"
        aria-checked={checked}
      />

      {/* Visual checkbox box */}
      <div className={`
        tp-checkbox-box
        flex items-center justify-center
        rounded-lg border-2
        transition-all duration-200 ease-out
        shrink-0
        ${checkboxSize}
        ${checked 
          ? colors.checked
          : `${colors.unchecked} bg-white hover:border-slate-700`
        }
      `}>
        {checked && (
          <Check 
            size={iconSize} 
            className="text-white font-bold flex-shrink-0" 
            strokeWidth={3} 
          />
        )}
      </div>

      {/* Label content */}
      {(label || icon) && (
        <span className="flex items-center gap-2">
          {icon && <span className="flex-shrink-0">{icon}</span>}
          {label && (
            <span className={`text-sm font-semibold transition-colors ${
              checked ? 'text-slate-900' : 'text-slate-600'
            }`}>
              {label}
            </span>
          )}
        </span>
      )}
    </label>
  );
};

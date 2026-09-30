import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'accent';
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'icon';
    isLoading?: boolean;
    leftIcon?: React.ReactNode;
    rightIcon?: React.ReactNode;
    fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
    children,
    className = '',
    variant = 'primary',
    size = 'md',
    isLoading = false,
    leftIcon,
    rightIcon,
    disabled,
    fullWidth = false,
    ...props
}) => {
    const baseStyles = `
        inline-flex items-center justify-center gap-2
        font-bold tracking-tight transition-all duration-200
        focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
        disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none
        active:scale-[0.98]
    `;

    const variants: Record<string, string> = {
        primary: `
            bg-gradient-to-r from-primary-500 to-primary-600 text-white
            shadow-lg shadow-primary-500/20
            hover:from-primary-600 hover:to-primary-700
            hover:shadow-xl hover:shadow-primary-500/25
            focus-visible:ring-primary-500
            rounded-xl
        `,
        secondary: `
            bg-slate-100 text-slate-800
            hover:bg-slate-200
            focus-visible:ring-slate-500
            rounded-xl
        `,
        outline: `
            bg-white border-2 border-slate-200 text-slate-700
            hover:border-primary-300 hover:text-primary-600 hover:bg-primary-50/50
            focus-visible:ring-primary-200
            rounded-xl
        `,
        ghost: `
            bg-transparent text-slate-600
            hover:bg-slate-100 hover:text-slate-900
            focus-visible:ring-slate-200
            rounded-xl
        `,
        danger: `
            bg-gradient-to-r from-danger-500 to-danger-600 text-white
            shadow-lg shadow-danger-500/20
            hover:from-danger-600 hover:to-danger-700
            focus-visible:ring-danger-500
            rounded-xl
        `,
        success: `
            bg-gradient-to-r from-success-500 to-success-600 text-white
            shadow-lg shadow-success-500/20
            hover:from-success-600 hover:to-success-700
            focus-visible:ring-success-500
            rounded-xl
        `,
        accent: `
            bg-gradient-to-r from-accent-400 to-accent-500 text-slate-900
            shadow-lg shadow-accent-400/20
            hover:from-accent-500 hover:to-accent-600
            hover:shadow-xl hover:shadow-accent-400/30
            focus-visible:ring-accent-500
            rounded-xl
        `,
    };

    const sizes: Record<string, string> = {
        sm: 'text-xs sm:text-sm px-3 sm:px-4 py-2 sm:py-2.5 min-h-[2.25rem] sm:min-h-[2.5rem]',
        md: 'text-xs sm:text-sm md:text-base px-3 sm:px-4 md:px-5 py-2 sm:py-2.5 md:py-3 min-h-[2.5rem] sm:min-h-[2.75rem] md:min-h-[3rem]',
        lg: 'text-sm sm:text-base md:text-lg px-4 sm:px-5 md:px-6 py-2.5 sm:py-3 md:py-3.5 min-h-[2.75rem] sm:min-h-[3rem] md:min-h-[3.25rem]',
        xl: 'text-base sm:text-lg md:text-xl px-5 sm:px-6 md:px-8 py-3 sm:py-4 md:py-5 min-h-[3rem] sm:min-h-[3.25rem] md:min-h-[3.5rem]',
        icon: 'p-2 sm:p-2.5 min-h-[2.25rem] sm:min-h-[2.5rem] min-w-[2.25rem] sm:min-w-[2.5rem]',
    };

    return (
        <button
            className={`
                ${baseStyles}
                ${variants[variant]}
                ${sizes[size]}
                ${fullWidth ? 'w-full' : ''}
                ${className}
            `.trim().replace(/\s+/g, ' ')}
            disabled={disabled || isLoading}
            aria-busy={isLoading}
            aria-live="polite"
            {...props}
        >
            {isLoading && <Loader2 className="animate-spin w-4 h-4" aria-hidden="true" />}
            {!isLoading && leftIcon}
            {children}
            {!isLoading && rightIcon}
        </button>
    );
};

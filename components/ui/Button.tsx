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
        font-semibold transition-colors duration-200
        focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
        disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none
        active:brightness-95
    `;

    const variants: Record<string, string> = {
        primary: `
            bg-gold-500 text-midnight-950
            hover:bg-gold-400
            focus-visible:ring-gold-500
            rounded-md
        `,
        secondary: `
            bg-slate-100 text-slate-800 border border-slate-200
            hover:bg-slate-200
            focus-visible:ring-slate-500
            rounded-md
        `,
        outline: `
            bg-transparent border border-slate-300 text-slate-700
            hover:border-gold-500 hover:text-gold-600 hover:bg-gold-50
            focus-visible:ring-gold-500
            rounded-md
        `,
        ghost: `
            bg-transparent text-slate-600
            hover:bg-slate-100 hover:text-slate-900
            focus-visible:ring-slate-200
            rounded-md
        `,
        danger: `
            bg-danger text-white
            hover:bg-red-600
            focus-visible:ring-danger-500
            rounded-md
        `,
        success: `
            bg-success text-white
            hover:bg-green-600
            focus-visible:ring-success-500
            rounded-md
        `,
        accent: `
            bg-gold-500 text-midnight-950
            hover:bg-gold-400
            focus-visible:ring-gold-500
            rounded-md
        `,
    };

    const sizes: Record<string, string> = {
        sm: 'text-xs px-3 min-h-8',
        md: 'text-sm px-4 min-h-10',
        lg: 'text-base px-5 min-h-12',
        xl: 'text-base px-6 min-h-12',
        icon: 'p-2 min-h-11 min-w-11',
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

import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label?: string;
    error?: string;
    icon?: React.ReactNode;
    helperText?: string;
    inputSize?: 'sm' | 'md' | 'lg';
}

export const Input: React.FC<InputProps> = ({
    label,
    error,
    icon,
    helperText,
    className = '',
    inputSize = 'md',
    id,
    ...props
}) => {
    const inputId = id || React.useId();

    const sizeClasses = {
        sm: 'h-11 px-3 text-sm',
        md: 'h-11 px-3 text-sm',
        lg: 'h-12 px-4 text-base',
    };

    return (
        <div className="w-full">
            {label && (
                <label
                    htmlFor={inputId}
                    className="block text-[13px] font-medium text-slate-600 mb-1.5"
                >
                    {label}
                </label>
            )}
            <div className="relative">
                {icon && (
                    <div className="absolute left-2 sm:left-3 md:left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {icon}
                    </div>
                )}
                <input
                    id={inputId}
                    className={`
                        w-full h-11 bg-white border rounded-md outline-none transition-all duration-200
                        placeholder:text-slate-400
                        ${icon ? 'pl-10 pr-3' : 'px-3'}
                        ${sizeClasses[inputSize]}
                        ${error
                            ? 'border-danger bg-danger/5 focus:border-danger focus:ring-2 focus:ring-danger/15'
                            : 'border-slate-200 hover:border-slate-300 focus:border-gold-500 focus:ring-2 focus:ring-gold-500/15'
                        }
                        ${className}
                    `}
                    aria-invalid={!!error}
                    aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
                    {...props}
                />
            </div>

            {error && (
                <p
                    id={`${inputId}-error`}
                    className="text-danger text-xs mt-1.5 font-medium flex items-center gap-1 animate-slide-down"
                >
                    <span className="w-1 h-1 rounded-full bg-danger-500" />
                    {error}
                </p>
            )}

            {!error && helperText && (
                <p
                    id={`${inputId}-helper`}
                    className="text-slate-500 text-xs mt-1.5"
                >
                    {helperText}
                </p>
            )}
        </div>
    );
};

// Textarea Component
interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
    label?: string;
    error?: string;
    helperText?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
    label,
    error,
    helperText,
    className = '',
    id,
    ...props
}) => {
    const inputId = id || React.useId();

    return (
        <div className="w-full">
            {label && (
                <label
                    htmlFor={inputId}
                    className="block text-[13px] font-medium text-slate-600 mb-1.5"
                >
                    {label}
                </label>
            )}
            <textarea
                id={inputId}
                className={`
                    w-full bg-white border rounded-md outline-none transition-all duration-200
                    px-3 py-3 min-h-[96px] resize-y text-sm
                    placeholder:text-slate-400
                    ${error
                        ? 'border-danger bg-danger/5 focus:border-danger focus:ring-2 focus:ring-danger/15'
                        : 'border-slate-200 hover:border-slate-300 focus:border-gold-500 focus:ring-2 focus:ring-gold-500/15'
                    }
                    ${className}
                `}
                aria-invalid={!!error}
                aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
                {...props}
            />

            {error && (
                <p id={`${inputId}-error`} className="text-danger text-xs mt-1.5 font-medium">
                    {error}
                </p>
            )}

            {!error && helperText && (
                <p id={`${inputId}-helper`} className="text-slate-500 text-xs mt-1.5">
                    {helperText}
                </p>
            )}
        </div>
    );
};

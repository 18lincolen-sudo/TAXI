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
        sm: 'py-2 sm:py-2.5 px-3 sm:px-4 text-xs sm:text-sm',
        md: 'py-2.5 sm:py-3 md:py-3.5 px-3 sm:px-4 md:px-5 text-xs sm:text-sm md:text-base',
        lg: 'py-3 sm:py-3.5 md:py-4 px-4 sm:px-5 md:px-6 text-sm sm:text-base md:text-lg',
    };

    return (
        <div className="w-full">
            {label && (
                <label
                    htmlFor={inputId}
                    className="block text-[10px] sm:text-xs md:text-sm font-bold text-slate-600 mb-1 sm:mb-1.5"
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
                        w-full bg-white border-2 rounded-xl outline-none transition-all duration-200
                        placeholder:text-slate-400
                        ${icon ? 'pl-8 sm:pl-10 md:pl-12 pr-3 sm:pr-4 md:pr-5' : 'px-3 sm:px-4 md:px-5'}
                        ${sizeClasses[inputSize]}
                        ${error
                            ? 'border-danger-300 bg-danger-50/50 focus:border-danger-400 focus:ring-4 focus:ring-danger-100'
                            : 'border-slate-200 hover:border-slate-300 focus:border-primary-400 focus:ring-4 focus:ring-primary-100'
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
                    className="text-danger-600 text-[9px] sm:text-xs md:text-sm mt-1 sm:mt-1.5 font-bold flex items-center gap-1 animate-slide-down"
                >
                    <span className="w-1 h-1 rounded-full bg-danger-500" />
                    {error}
                </p>
            )}

            {!error && helperText && (
                <p
                    id={`${inputId}-helper`}
                    className="text-slate-400 text-[9px] sm:text-xs md:text-sm mt-1 sm:mt-1.5"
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
                    className="block text-[10px] sm:text-xs md:text-sm font-bold text-slate-600 mb-1 sm:mb-1.5"
                >
                    {label}
                </label>
            )}
            <textarea
                id={inputId}
                className={`
                    w-full bg-white border-2 rounded-xl outline-none transition-all duration-200
                    px-3 sm:px-4 md:px-5 py-2 sm:py-3 md:py-4 min-h-[80px] sm:min-h-[100px] md:min-h-[120px] resize-y text-xs sm:text-sm md:text-base
                    placeholder:text-slate-400
                    ${error
                        ? 'border-danger-300 bg-danger-50/50 focus:border-danger-400 focus:ring-4 focus:ring-danger-100'
                        : 'border-slate-200 hover:border-slate-300 focus:border-primary-400 focus:ring-4 focus:ring-primary-100'
                    }
                    ${className}
                `}
                aria-invalid={!!error}
                aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
                {...props}
            />

            {error && (
                <p id={`${inputId}-error`} className="text-danger-600 text-[9px] sm:text-xs md:text-sm mt-1 sm:mt-1.5 font-bold">
                    {error}
                </p>
            )}

            {!error && helperText && (
                <p id={`${inputId}-helper`} className="text-slate-400 text-[9px] sm:text-xs md:text-sm mt-1 sm:mt-1.5">
                    {helperText}
                </p>
            )}
        </div>
    );
};

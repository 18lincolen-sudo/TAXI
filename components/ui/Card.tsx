import React from 'react';

interface CardProps {
    children: React.ReactNode;
    className?: string;
    title?: React.ReactNode;
    action?: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({ children, className = '', title, action }) => {
    const titleId = React.useId();

    return (
        <section
            className={`card overflow-hidden ${className}`}
            aria-labelledby={title ? titleId : undefined}
        >
            {(title || action) && (
                <div className="p-3 sm:p-4 md:p-6 border-b border-slate-100 flex justify-between items-center bg-white gap-2 sm:gap-3">
                    <div id={titleId} className="text-base sm:text-lg md:text-xl font-bold text-slate-800">{title}</div>
                    <div>{action}</div>
                </div>
            )}
            <div className="p-3 sm:p-4 md:p-6">
                {children}
            </div>
        </section>
    );
};

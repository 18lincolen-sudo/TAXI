import React, { useEffect } from 'react';

export const TestError: React.FC = () => {
    useEffect(() => {
        throw new Error("This is a manually triggered test error to verify ErrorBoundary.");
    }, []);

    return <div className="p-10 text-center">Loading Error...</div>;
};

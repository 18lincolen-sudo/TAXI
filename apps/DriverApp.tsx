import React, { useState, useEffect, lazy, Suspense, useCallback } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ThemeToggle } from '../components/ThemeToggle';
import { Loader2 } from 'lucide-react';
import { DRIVER_ROUTES } from '../config/routes';

// Lazy-loaded pages
const DriverLogin = lazy(() => import('../pages/DriverLogin').then(m => ({ default: m.DriverLogin })));
const DriverPortal = lazy(() => import('../pages/DriverPortal').then(m => ({ default: m.DriverPortal })));
const DriverRegistration = lazy(() => import('../pages/DriverRegistration').then(m => ({ default: m.DriverRegistration })));
const AcceptRide = lazy(() => import('../pages/AcceptRide').then(m => ({ default: m.AcceptRide })));
const CompleteRide = lazy(() => import('../pages/CompleteRide').then(m => ({ default: m.CompleteRide })));
const PaymentPortal = lazy(() => import('../pages/PaymentPortal').then(m => ({ default: m.PaymentPortal })));
const LoadingSpinner = () => (
    <div className="flex h-screen w-screen items-center justify-center bg-[#0F172A] fixed inset-0 z-50">
        <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-[#FACC15] animate-spin" />
            <p className="text-slate-500 font-bold animate-pulse">טוען פורטל נהג...</p>
        </div>
    </div>
);

// Move ProtectedPortal OUTSIDE the main component to prevent remount on every render
const ProtectedPortal: React.FC<{ isAuthenticated: boolean; onLogout: () => void }> = ({ isAuthenticated, onLogout }) => {
    const location = useLocation();
    if (!isAuthenticated) return <Navigate to={DRIVER_ROUTES.home} replace state={{ from: location }} />;
    return <DriverPortal onLogout={onLogout} />;
};

export const DriverApp: React.FC = () => {
    const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem('taxi_driver_token'));
    const [firebaseSessionReady, setFirebaseSessionReady] = useState(() => !localStorage.getItem('taxi_driver_token'));

    useEffect(() => {
        if (!isAuthenticated) {
            setFirebaseSessionReady(true);
            return;
        }

        let cancelled = false;
        setFirebaseSessionReady(false);
        const token = localStorage.getItem('taxi_driver_token') || '';
        import('../services/firebaseSession')
            .then(({ initializeFirebaseSession }) => initializeFirebaseSession(token))
            .then(ready => {
                if (!ready) console.warn('[DriverApp] Firebase realtime session unavailable; driver actions continue through GAS.');
            })
            .catch(error => console.warn('[DriverApp] Firebase session bootstrap failed:', error))
            .finally(() => {
                if (!cancelled) setFirebaseSessionReady(true);
            });

        return () => { cancelled = true; };
    }, [isAuthenticated]);

    const handleLogin = useCallback(() => setIsAuthenticated(true), []);
    const handleLogout = useCallback(() => {
        void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
        localStorage.removeItem('taxi_driver_token');
        localStorage.removeItem('taxi_driver_id');
        setIsAuthenticated(false);
    }, []);

    return (
        <div className="app-shell-driver relative" dir="rtl">
            <div className="fixed top-4 right-4 z-50">
                <ThemeToggle />
            </div>
            <ErrorBoundary>
                <HashRouter>
                    <Suspense fallback={<LoadingSpinner />}>
                        <Routes>
                            {/* Home is login (or redirect to portal if authenticated) */}
                            <Route
                                path={DRIVER_ROUTES.home}
                                element={
                                    isAuthenticated
                                        ? <Navigate to={DRIVER_ROUTES.portal} replace />
                                        : <DriverLogin onLogin={handleLogin} />
                                }
                            />
                            <Route path={DRIVER_ROUTES.portalLegacy} element={<Navigate to={DRIVER_ROUTES.portal} replace />} />
                            <Route path={DRIVER_ROUTES.portal} element={
                                firebaseSessionReady
                                    ? <ProtectedPortal isAuthenticated={isAuthenticated} onLogout={handleLogout} />
                                    : <div className="min-h-screen flex items-center justify-center bg-[#0F172A] text-slate-300 font-bold">מתחבר לשירותי הנהג…</div>
                            } />
                            <Route path={DRIVER_ROUTES.register} element={<DriverRegistration />} />
                            <Route path={DRIVER_ROUTES.acceptRide} element={<AcceptRide />} />
                            <Route path={DRIVER_ROUTES.completeRide} element={<CompleteRide />} />
                            <Route path={DRIVER_ROUTES.rideDetails} element={<CompleteRide />} />
                            <Route path={DRIVER_ROUTES.payment} element={<PaymentPortal />} />
                            <Route path="*" element={<Navigate to={DRIVER_ROUTES.home} replace />} />
                        </Routes>
                    </Suspense>
                </HashRouter>
            </ErrorBoundary>
        </div>
    );
};

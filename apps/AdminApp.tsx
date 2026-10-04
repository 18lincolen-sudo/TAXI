import React, { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AdminLayout } from '../components/AdminLayout';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ThemeToggle } from '../components/ThemeToggle';
import { ADMIN_ROUTES } from '../config/routes';
import { sendToBackend } from '../services/adminApi';

// Lazy-loaded pages
const Login = lazy(() => import('../pages/Login').then(m => ({ default: m.Login })));
const AdminDashboard = lazy(() => import('../pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const Settings = lazy(() => import('../pages/Settings').then(m => ({ default: m.Settings })));
const ManualDriverAdd = lazy(() => import('../pages/ManualDriverAdd').then(m => ({ default: m.ManualDriverAdd })));
const DriverDetails = lazy(() => import('../pages/DriverDetails').then(m => ({ default: m.DriverDetails })));
const MarketingDashboard = lazy(() => import('../pages/MarketingDashboard').then(m => ({ default: m.MarketingDashboard })));
const AdminAnalytics = lazy(() => import('../pages/AdminAnalytics').then(m => ({ default: m.AdminAnalytics })));
const AdminPublisher = lazy(() => import('../pages/AdminPublisher').then(m => ({ default: m.AdminPublisher })));

const LoadingSpinner = () => (
    <div className="flex h-screen w-screen items-center justify-center bg-[#0F172A] fixed inset-0 z-50">
        <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-slate-500 font-bold animate-pulse">טוען מערכת ניהול...</p>
        </div>
    </div>
);

export const AdminApp: React.FC = () => {
    const hasStoredSession = () => {
        const token = localStorage.getItem('taxi_auth_token');
        const expires = localStorage.getItem('taxi_auth_expires_at');
        return !!token && (!expires || Number(expires) > Date.now());
    };
    const [isAuthenticated, setIsAuthenticated] = useState(hasStoredSession);
    const [firebaseSessionReady, setFirebaseSessionReady] = useState(() => !hasStoredSession());

    useEffect(() => {
        if (!isAuthenticated) {
            setFirebaseSessionReady(true);
            return;
        }

        let cancelled = false;
        setFirebaseSessionReady(false);
        const token = localStorage.getItem('taxi_auth_token') || '';
        import('../services/firebaseSession')
            .then(({ initializeFirebaseSession }) => initializeFirebaseSession(token))
            .then(ready => {
                if (!ready) console.warn('[AdminApp] Firebase realtime session unavailable; GAS remains the authoritative API.');
            })
            .catch(error => console.warn('[AdminApp] Firebase session bootstrap failed:', error))
            .finally(() => {
                if (!cancelled) setFirebaseSessionReady(true);
            });

        return () => { cancelled = true; };
    }, [isAuthenticated]);

    // Validate stored token against server
    useEffect(() => {
        const token = localStorage.getItem('taxi_auth_token');
        if (token && isAuthenticated) {
            sendToBackend('checkAuth', { token }).then(res => {
                // Only logout if the server explicitly rejects the token (Unauthorized)
                if (!res.ok && res.error && String(res.error).toLowerCase().includes('unauthorized')) {
                    console.warn("Session expired or invalid token - logging out.");
                    void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
                    localStorage.removeItem('taxi_auth_token');
                    localStorage.removeItem('taxi_auth_expires_at');
                    setIsAuthenticated(false);
                }
            }).catch(() => { /* silent skip on network errors to prevent false logouts */ });
        }
    }, [isAuthenticated]);

    const handleLogin = () => {
        setFirebaseSessionReady(false);
        setIsAuthenticated(true);
    };
    const handleLogout = () => {
        void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
        localStorage.removeItem('taxi_auth_token');
        localStorage.removeItem('taxi_auth_expires_at');
        setIsAuthenticated(false);
    };

    const ProtectedRoutes = () => {
        if (!isAuthenticated) return <Navigate to="/" replace />;
        if (!firebaseSessionReady) return <LoadingSpinner />;
        return <AdminLayout onLogout={handleLogout}><Outlet /></AdminLayout>;
    };

    return (
        <div className="app-shell-admin relative" dir="rtl">
            <div className="fixed top-4 right-4 z-50">
                <ThemeToggle />
            </div>
            <ErrorBoundary>
                <HashRouter>
                    <Suspense fallback={<LoadingSpinner />}>
                        <Routes>
                            {/* Home is login (or redirect to dashboard if authenticated) */}
                            <Route
                                path={ADMIN_ROUTES.home}
                                element={
                                    isAuthenticated
                                        ? <Navigate to={ADMIN_ROUTES.dashboard} replace />
                                        : <Login onLogin={handleLogin} />
                                }
                            />
                            <Route element={
                                <ErrorBoundary key="admin-boundary">
                                    <ProtectedRoutes />
                                </ErrorBoundary>
                            }>
                                <Route path={ADMIN_ROUTES.dashboardLegacy} element={<Navigate to={ADMIN_ROUTES.dashboard} replace />} />
                                <Route path={ADMIN_ROUTES.dashboard} element={<AdminDashboard />} />
                                <Route path={ADMIN_ROUTES.analytics} element={<AdminAnalytics />} />
                                <Route path={ADMIN_ROUTES.settings} element={<Settings />} />
                                <Route path={ADMIN_ROUTES.manualAddDriver} element={<ManualDriverAdd />} />
                                <Route path={ADMIN_ROUTES.marketing} element={<MarketingDashboard />} />
                                <Route path={ADMIN_ROUTES.publish} element={<AdminPublisher />} />
                                <Route path={ADMIN_ROUTES.driverDetails} element={<DriverDetails />} />
                            </Route>
                            <Route path="*" element={<Navigate to={ADMIN_ROUTES.home} replace />} />
                        </Routes>
                    </Suspense>
                </HashRouter>
            </ErrorBoundary>
        </div>
    );
};

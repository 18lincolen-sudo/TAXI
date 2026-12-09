import React, { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AdminLayout } from '../components/AdminLayout';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ADMIN_ROUTES } from '../config/routes';
import { sendToBackend } from '../services/adminApi';
import { TaxiLoadingScreen } from '../components/TaxiLoadingScreen';
import { AdminThemeToggle } from '../components/AdminThemeToggle';
import { AdminPaymentAlerts } from '../components/AdminPaymentAlerts';

// Lazy-loaded pages
const Login = lazy(() => import('../pages/Login').then(m => ({ default: m.Login })));
const AdminDashboard = lazy(() => import('../pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const Settings = lazy(() => import('../pages/Settings').then(m => ({ default: m.Settings })));
const ManualDriverAdd = lazy(() => import('../pages/ManualDriverAdd').then(m => ({ default: m.ManualDriverAdd })));
const DriverDetails = lazy(() => import('../pages/DriverDetails').then(m => ({ default: m.DriverDetails })));
const MarketingDashboard = lazy(() => import('../pages/MarketingDashboard').then(m => ({ default: m.MarketingDashboard })));
const AdminAnalytics = lazy(() => import('../pages/AdminAnalytics').then(m => ({ default: m.AdminAnalytics })));
const AdminPublisher = lazy(() => import('../pages/AdminPublisher').then(m => ({ default: m.AdminPublisher })));

const LoadingSpinner = () => <TaxiLoadingScreen label={'\u05D8\u05D5\u05E2\u05DF \u05D0\u05EA \u05DE\u05E2\u05E8\u05DB\u05EA \u05D4\u05E0\u05D9\u05D4\u05D5\u05DC...'} theme="dark" dir="rtl" />;

const ProtectedRoutes: React.FC<{
    isAuthenticated: boolean;
    isDarkTheme: boolean;
    onLogout: () => void;
    onToggleTheme: () => void;
}> = ({ isAuthenticated, isDarkTheme, onLogout, onToggleTheme }) => {
    if (!isAuthenticated) return <Navigate to="/" replace />;
    return (
        <AdminLayout onLogout={onLogout} isDarkTheme={isDarkTheme} onToggleTheme={onToggleTheme}>
            <Outlet />
        </AdminLayout>
    );
};

export const AdminApp: React.FC = () => {
    const hasStoredSession = () => {
        const token = localStorage.getItem('taxi_auth_token');
        const expires = localStorage.getItem('taxi_auth_expires_at');
        return !!token && (!expires || Number(expires) > Date.now());
    };
    const [isAuthenticated, setIsAuthenticated] = useState(hasStoredSession);
    const [isDarkTheme, setIsDarkTheme] = useState(() => {
        if (typeof window === 'undefined') return true;
        return localStorage.getItem('admin-theme-v2') === 'dark';
    });

    useEffect(() => {
        localStorage.setItem('admin-theme-v2', isDarkTheme ? 'dark' : 'light');
        document.documentElement.style.colorScheme = isDarkTheme ? 'dark' : 'light';
        document.body.classList.toggle('admin-theme-light', !isDarkTheme);
        document.body.style.colorScheme = isDarkTheme ? 'dark' : 'light';
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDarkTheme ? '#111319' : '#f3f5f8');
    }, [isDarkTheme]);

    // Fetch the dashboard bundle while the administrator enters credentials.
    // This removes the lazy-import waterfall after a successful login.
    useEffect(() => {
        void import('../pages/AdminDashboard');
    }, []);

    useEffect(() => {
        if (!isAuthenticated) {
            return;
        }

        let cancelled = false;
        const token = localStorage.getItem('taxi_auth_token') || '';
        import('../services/firebaseSession')
            .then(({ initializeFirebaseSession }) => initializeFirebaseSession(token))
            .then(ready => {
                if (!ready) console.warn('[AdminApp] Firebase realtime session unavailable; GAS remains the authoritative API.');
            })
            .catch(error => console.warn('[AdminApp] Firebase session bootstrap failed:', error))
            .finally(() => {
                if (!cancelled) {
                    window.dispatchEvent(new Event('admin-firebase-bootstrap-complete'));
                }
            });

        return () => { cancelled = true; };
    }, [isAuthenticated]);

    useEffect(() => {
        const handleExpiredAdminSession = () => {
            localStorage.removeItem('taxi_auth_token');
            localStorage.removeItem('taxi_auth_expires_at');
            void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
            setIsAuthenticated(false);
        };
        window.addEventListener('admin-session-expired', handleExpiredAdminSession);
        return () => window.removeEventListener('admin-session-expired', handleExpiredAdminSession);
    }, []);

    // Validate stored token against server
    useEffect(() => {
        const token = localStorage.getItem('taxi_auth_token');
        if (token && isAuthenticated) {
            sendToBackend('checkAuth', { token }).then(res => {
                // Only logout if the server explicitly rejects the token (Unauthorized)
                const authError = String(res.error || '').toLowerCase();
                if (!res.ok && (authError.includes('unauthorized') || authError.includes('invalid token'))) {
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
        setIsAuthenticated(true);
    };
    const handleLogout = () => {
        void import('../services/firebaseSession').then(({ clearFirebaseSession }) => clearFirebaseSession());
        localStorage.removeItem('taxi_auth_token');
        localStorage.removeItem('taxi_auth_expires_at');
        setIsAuthenticated(false);
    };

    return (
        <div className={`app-shell-admin relative ${isDarkTheme ? '' : 'admin-theme-light'}`} dir="rtl">
            <ErrorBoundary>
                <HashRouter>
                    <AdminPaymentAlerts enabled={isAuthenticated} />
                    <Suspense fallback={<LoadingSpinner />}>
                        <Routes>
                            {/* Home is login (or redirect to dashboard if authenticated) */}
                            <Route
                                path={ADMIN_ROUTES.home}
                                element={
                                    isAuthenticated
                                        ? <Navigate to={ADMIN_ROUTES.dashboard} replace />
                                        : <Login onLogin={handleLogin} isDarkTheme={isDarkTheme} onToggleTheme={() => setIsDarkTheme(current => !current)} />
                                }
                            />
                            <Route element={
                                <ErrorBoundary key="admin-boundary">
                                    <ProtectedRoutes
                                        isAuthenticated={isAuthenticated}
                                        isDarkTheme={isDarkTheme}
                                        onLogout={handleLogout}
                                        onToggleTheme={() => setIsDarkTheme(current => !current)}
                                    />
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

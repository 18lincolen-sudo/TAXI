import React, { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useDriverAuth } from '../hooks/useDriverAuth';
import { Loader2 } from 'lucide-react';
import { DriverPendingPage } from './DriverPendingPage'; // MISSING-004 FIX
import { DriverStatePanel } from './DriverStatePanel';

interface DriverGuardProps {
    children: React.ReactNode;
    requireStrongAuth?: boolean; // Requires Token (Portal)
    requireIdentity?: boolean;   // Requires at least Phone (Ride Details)
}

export const DriverGuard: React.FC<DriverGuardProps> = ({ children, requireStrongAuth = false, requireIdentity = true }) => {
    const { isAuthenticated, isIdentified, loading, driver } = useDriverAuth(requireStrongAuth);
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        if (loading) return;

        if (requireStrongAuth && !isAuthenticated) {
            navigate('/driver/login', { state: { from: location } });
        } else if (requireIdentity && !isAuthenticated && !isIdentified) {
            navigate('/driver/login', { state: { from: location } });
        }
    }, [loading, isAuthenticated, isIdentified, requireStrongAuth, requireIdentity, navigate, location]);

    if (loading) {
        return (
            <div className="driver-state-page">
                <DriverStatePanel
                    icon={Loader2}
                    title="בודקים את פרטי הנהג"
                    tone="loading"
                    description={<p>מאמתים את ההתחברות ומכינים את אזור הנהג.</p>}
                />
            </div>
        );
    }

    if (requireStrongAuth && !isAuthenticated) return null;
    if (requireIdentity && !isAuthenticated && !isIdentified) return null;

    // MISSING-004 FIX: Show pending-approval page so new drivers aren't dropped into a blank screen
    if (isAuthenticated && driver && (driver.status === 'pending_approval' || driver.status === 'pending' || driver.status === 'blocked')) {
        const handleLogout = () => {
            localStorage.removeItem('taxi_driver_token');
            localStorage.removeItem('taxi_driver_id');
            navigate('/driver/login');
        };
        return (
            <DriverPendingPage
                driverName={driver.driverName}
                driverPhone={driver.phone}
                onLogout={handleLogout}
            />
        );
    }

    return <>{children}</>;
};

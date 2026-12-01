import { useState, useEffect } from 'react';
import { isValidPhone, normalizePhone } from '../utils/phone';
import { getDriverPortalData } from '../services/driverApi';
import { DriverPortalData } from '../types';

interface UseDriverAuthResult {
    isAuthenticated: boolean; // Has Valid Token (Strong Auth)
    isIdentified: boolean;    // Has Phone (Weak Auth)
    driverId: string | null;
    phone: string | null;
    driver: DriverPortalData['driver'] | null;
    loading: boolean;
    validedOnServer: boolean;
}

export const useDriverAuth = (shouldVerifyToken = false): UseDriverAuthResult => {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [isIdentified, setIsIdentified] = useState(false);
    const [driverId, setDriverId] = useState<string | null>(null);
    const [phone, setPhone] = useState<string | null>(null);
    const [driver, setDriver] = useState<DriverPortalData['driver'] | null>(null);
    const [loading, setLoading] = useState(true);
    const [validedOnServer, setValidedOnServer] = useState(false);

    useEffect(() => {
        const checkAuth = async () => {
            setLoading(true);
            try {
                // 1. Check Token (Strong Auth)
                const token = localStorage.getItem('taxi_driver_token');
                const storedDriverId = localStorage.getItem('taxi_driver_id');

                let validToken = false;

                if (token && storedDriverId) {
                    // Optional: Server-side verification to prevent spoofing
                    if (shouldVerifyToken) {
                        try {
                            const res = await getDriverPortalData();
                            if (res.ok && res.data) {
                                validToken = true;
                                setValidedOnServer(true);
                                setDriver(res.data.driver);
                            } else {
                                // If token is invalid on server, clear it
                                console.warn("Token invalid on server, clearing...");
                                localStorage.removeItem('taxi_driver_token');
                                localStorage.removeItem('taxi_driver_id');
                            }
                        } catch (err) {
                            console.error("Token verification failed", err);
                            // Decide if we want to fail auth on network error or be optimistic
                            // For security, usually fail. For offline-first, maybe optimistic.
                            // Here we assume online.
                        }
                    } else {
                        validToken = true; // Optimistic
                    }

                    if (validToken) {
                        setIsAuthenticated(true);
                        setDriverId(storedDriverId);
                    } else {
                        setIsAuthenticated(false);
                    }
                } else {
                    setIsAuthenticated(false);
                }

                // 2. Check Phone (Identity)
                const storedPhone = localStorage.getItem('driver_phone');
                const normalized = storedPhone ? normalizePhone(storedPhone) : null;
                if (storedPhone && normalized && isValidPhone(normalized)) {
                    setIsIdentified(true);
                    setPhone(normalized);
                } else {
                    setIsIdentified(false);
                }

            } catch (e) {
                console.error("Auth Exception", e);
                setIsAuthenticated(false);
                setIsIdentified(false);
            } finally {
                setLoading(false);
            }
        };

        checkAuth();
    }, [shouldVerifyToken]);

    return { isAuthenticated, isIdentified, driverId, phone, driver, loading, validedOnServer };
};

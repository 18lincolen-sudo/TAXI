import { createSlice, PayloadAction } from '@reduxjs/toolkit';
// FE-10/FE-15: Import resetHealthMonitorBlock in login pages (not here — slices are sync).
// See: services/systemHealthMonitor.ts → resetHealthMonitorBlock()

interface AuthState {
    isAdminAuthenticated: boolean;
    isDriverAuthenticated: boolean;
    adminToken: string | null;
    driverToken: string | null;
    driverId: string | null;
    scriptUrl: string | null;
    isLoading: boolean;
}

// Initial state derived from localStorage for immediate consistency across refreshes
const getInitialState = (): AuthState => {
    const adminToken = localStorage.getItem('taxi_auth_token');
    const legacyAdminToken = localStorage.getItem('taxi_admin_token');
    const adminExpires = localStorage.getItem('taxi_auth_expires_at');
    const driverToken = localStorage.getItem('taxi_driver_token');
    const driverId = localStorage.getItem('taxi_driver_id');
    const scriptUrl = localStorage.getItem('taxi_app_script_url') || localStorage.getItem('taxi_app_script_url_v3');

    const resolvedAdminToken = adminToken || legacyAdminToken;
    const isAdminAuth = !!resolvedAdminToken && (!adminExpires || Number(adminExpires) > Date.now());
    const isDriverAuth = !!driverToken;

    if (!adminToken && legacyAdminToken) {
        localStorage.setItem('taxi_auth_token', legacyAdminToken);
    }

    return {
        isAdminAuthenticated: isAdminAuth,
        isDriverAuthenticated: isDriverAuth,
        adminToken: isAdminAuth ? resolvedAdminToken : null,
        driverToken: isDriverAuth ? driverToken : null,
        driverId: isDriverAuth ? driverId : null,
        scriptUrl: scriptUrl,
        isLoading: false,
    };
};

const authSlice = createSlice({
    name: 'auth',
    initialState: getInitialState(),
    reducers: {
        setAdminLogin: (state, action: PayloadAction<{ token: string; expiresAt?: number }>) => {
            state.isAdminAuthenticated = true;
            state.adminToken = action.payload.token;
            localStorage.setItem('taxi_auth_token', action.payload.token);
            localStorage.removeItem('taxi_admin_token');
            // FE-10: Always persist an expiry (default 8h) so runtime checks have a value to compare.
            const expiresAt = action.payload.expiresAt ?? Date.now() + 8 * 60 * 60 * 1000;
            localStorage.setItem('taxi_auth_expires_at', String(expiresAt));
        },
        setScriptUrl: (state, action: PayloadAction<string>) => {
            state.scriptUrl = action.payload;
            localStorage.setItem('taxi_app_script_url', action.payload);
        },
        setAdminLogout: (state) => {
            state.isAdminAuthenticated = false;
            state.adminToken = null;
            localStorage.removeItem('taxi_auth_token');
            localStorage.removeItem('taxi_admin_token');
            localStorage.removeItem('taxi_auth_expires_at');
        },
        setDriverLogin: (state, action: PayloadAction<{ token: string; driverId: string }>) => {
            state.isDriverAuthenticated = true;
            state.driverToken = action.payload.token;
            state.driverId = action.payload.driverId;
            localStorage.setItem('taxi_driver_token', action.payload.token);
            localStorage.setItem('taxi_driver_id', action.payload.driverId);
        },
        setDriverLogout: (state) => {
            state.isDriverAuthenticated = false;
            state.driverToken = null;
            state.driverId = null;
            localStorage.removeItem('taxi_driver_token');
            localStorage.removeItem('taxi_driver_id');
        },
        setAuthLoading: (state, action: PayloadAction<boolean>) => {
            state.isLoading = action.payload;
        }
    },
});

export const { 
    setAdminLogin, 
    setAdminLogout,
    setDriverLogin, 
    setDriverLogout,
    setScriptUrl,
    setAuthLoading 
} = authSlice.actions;

export default authSlice.reducer;

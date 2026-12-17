import { ApiResponse, AcceptRidePayload, DriverPortalData, DriverRegistrationPayload, DriverRegistrationResponse, Order, Driver, SystemSettings, VehicleLookup } from '../types';
import { sendToBackend, initializeApiUrl, compareIds } from './api';

export { initializeApiUrl, sendToBackend, compareIds };

const sendDriverRequest = <T>(action: string, payload: Record<string, unknown>) => {
  const token = getDriverToken(false);
  if (!token) {
    return Promise.resolve<ApiResponse<T>>({
      ok: false,
      error: 'נדרשת התחברות לחשבון הנהג כדי לבצע פעולה זו.',
      error_code: 'MISSING_DRIVER_SESSION',
    });
  }
  return sendToBackend<T>(action, payload, { token, timeoutMs: 20000 });
};

/**
 * Driver-specific API service
 */
const getDriverToken = (required = true) => {
  const token = localStorage.getItem('taxi_driver_token') || '';
  if (!token && required) {
    console.warn('[driverApi] No driver token found in localStorage');
  }
  return token;
};

export const driverApi = {
  /**
   * Register a new driver
   */
  register: (payload: DriverRegistrationPayload): Promise<ApiResponse<any>> =>
    sendToBackend('registerDriver', payload),

  /**
   * Request OTP for driver login
   */
  requestOTP: (phone: string): Promise<ApiResponse<any>> =>
    sendToBackend('requestOTP', { phone, type: 'driver' }),

  /**
   * Verify OTP
   */
  verifyOTP: (phone: string, otp: string): Promise<ApiResponse<any>> =>
    sendToBackend('verifyOTP', { phone, otp, type: 'driver' }),

  /**
   * Get driver portal data (stats and recent rides)
   * MISSING-008: Supports pagination
   */
  getPortalData: (page: number = 1, limit: number = 20): Promise<ApiResponse<DriverPortalData>> => {
    const token = getDriverToken();
    return sendToBackend('getDriverPortalData', { page, limit }, { token });
  },

  /** List only dispatchable rides for an authenticated active driver. */
  getAvailableRides: (): Promise<ApiResponse<{ items: Order[] }>> => {
    const token = getDriverToken();
    return sendToBackend('getAvailableRides', {}, { token });
  },

  /**
   * Update driver's real-time location
   */
  updateLocation: (driverId: string, lat: number, lng: number): Promise<ApiResponse<any>> => {
    const token = getDriverToken();
    return sendToBackend('updateDriverLocation', { driverId, lat, lng }, { token });
  },

  /**
   * Update driver's online/offline status
   * ISSUE-004: Respects spreadsheet status (ACTIVE/BLOCKED)
   */
  updateStatus: (driverId: string, status: string, location?: { lat: number; lng: number }): Promise<ApiResponse<any>> => {
    const token = getDriverToken();
    return sendToBackend('updateDriverStatus', { driverId, status, location }, { token });
  },

  getDailyReport: (date?: string): Promise<ApiResponse<any>> => {
    const token = getDriverToken();
    return sendToBackend('getDriverDailyReport', { date }, { token });
  },

  /**
   * Accept an available ride
   */
  acceptRide: (payload: AcceptRidePayload, verifiedToken?: string): Promise<ApiResponse<any>> => {
    // The backend requires a valid driver session. Prefer the token returned by
    // OTP verification in this acceptance attempt over potentially stale storage.
    const token = verifiedToken || getDriverToken(false);
    if (!token) console.warn('[driverApi.acceptRide] Missing authenticated driver session.');
    const normalizedPhone = payload.phone.replace(/\D/g, '');
    console.log('[driverApi.acceptRide] Sending:', {
      orderId: payload.orderId,
      hasToken: !!token
    });
    return sendToBackend('acceptRideByPhone', { ...payload, phone: normalizedPhone }, { token });
  },

  /**
   * Mark a ride as explicitly completed or reported paid
   */
  completeRide: (orderId: string, phone: string): Promise<ApiResponse<any>> => {
    return sendDriverRequest('completeOrder', { orderId, phone });
  },

  getPaymentInfo: (orderId: string, phone: string): Promise<ApiResponse<any>> =>
    sendDriverRequest('getPaymentInfo', { orderId, phone }),

  getOrderDetails: (orderId: string, phone: string): Promise<ApiResponse<any>> =>
    sendDriverRequest('getOrderDetails', { orderId, phone }),

  updateOrder: (payload: Record<string, unknown>): Promise<ApiResponse<any>> =>
    sendDriverRequest('updateOrder', payload),

  markPaymentCompleted: (orderId: string, phone: string): Promise<ApiResponse<any>> =>
    sendDriverRequest('markPaymentCompleted', { orderId, phone }),

  /**
   * Get monthly earnings report
   */
  getMonthlyReport: (driverId: string, month: number, year: number): Promise<ApiResponse<any>> => {
    const token = getDriverToken();
    return sendToBackend('generateMonthlyReport', { driverId, month, year }, { token });
  },

  /**
   * Update driver profile details
   */
  updateProfile: (updates: Partial<Driver>): Promise<ApiResponse<{ vehicle: VehicleLookup }>> => {
    const token = getDriverToken();
    return sendToBackend<{ vehicle: VehicleLookup }>('updateDriverProfile', { updates }, { token });
  },

  requestPhoneChangeOtp: (phone: string): Promise<ApiResponse<any>> =>
    sendToBackend('requestOTP', { phone, type: 'driver_phone_change' }, { token: getDriverToken() }),

  verifyPhoneChangeOtp: (phone: string, otp: string): Promise<ApiResponse<any>> =>
    sendToBackend('verifyOTP', { phone, otp, type: 'driver_phone_change' }, { token: getDriverToken() }),

  /**
   * Get system settings (public)
   */
  getSettings: (): Promise<ApiResponse<SystemSettings>> =>
    sendToBackend('getSystemSettings')
};

export const lookupVehicle = (plate: string): Promise<ApiResponse<VehicleLookup>> =>
  sendToBackend<VehicleLookup>('lookupVehicle', { plate }, { timeoutMs: 20000 });

export const registerDriverSelf = (payload: Record<string, unknown>): Promise<ApiResponse<DriverRegistrationResponse>> =>
  sendToBackend<DriverRegistrationResponse>('registerDriverSelf', payload);

export const registerDriverAndAssignOrder = (
  payload: Record<string, unknown>,
  journeyToken?: string
): Promise<ApiResponse<DriverRegistrationResponse>> =>
  sendToBackend<DriverRegistrationResponse>(
    'registerDriverAndAssignOrder',
    payload,
    journeyToken ? { token: journeyToken } : undefined
  );

export interface DriverRideJourney {
  journeyToken: string;
  phone: string;
  driverStatus: string;
  registered: boolean;
}

export const confirmDriverForOffer = (
  payload: Record<string, unknown>
): Promise<ApiResponse<DriverRideJourney>> =>
  sendToBackend<DriverRideJourney>('confirmDriverForOffer', payload);

// Re-export for backward compatibility if needed during migration
export const registerDriver = driverApi.register;
export const requestOTP = driverApi.requestOTP;
export const verifyOTP = driverApi.verifyOTP;
export const getDriverPortalData = driverApi.getPortalData;
export const getAvailableRides = driverApi.getAvailableRides;
export const updateDriverLocation = driverApi.updateLocation;
export const updateDriverStatus = driverApi.updateStatus;
export const acceptRideByPhone = driverApi.acceptRide;
export const completeOrder = driverApi.completeRide;
export const generateMonthlyReport = driverApi.getMonthlyReport;
export const getDriverDailyReport = driverApi.getDailyReport;
export const updateDriverProfile = driverApi.updateProfile;
export const getSystemSettings = driverApi.getSettings;
export const markPaymentCompleted = (p: { orderId: string, phone: string }) => {
  const token = getDriverToken();
  return sendToBackend<any>('markPaymentCompleted', p, { token });
};

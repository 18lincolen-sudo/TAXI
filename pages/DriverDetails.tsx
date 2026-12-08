
import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { updateDriverLocation, getDriver, clearDriverDebt, adminRecheckVehicle, updateDriverStatus } from '../services/adminApi';
import { Driver } from '../types';
import { MapPin, Navigation, User, Phone, Shield, ArrowRight, Loader2, Car, RefreshCw, Ban, Unlock } from 'lucide-react';
import { Toast } from '../components/Toast';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { formatVehicleDate, hasVehicleFlag, vehicleStatusLabel } from '../utils/vehicle';

export const DriverDetails: React.FC = () => {
  const { driverId } = useParams<{ driverId: string }>();
  const [driver, setDriver] = useState<Driver | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [locStatus, setLocStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  // Toast + Confirm state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isRecheckingVehicle, setIsRecheckingVehicle] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  useEffect(() => {
    if (driverId) fetchDriver(driverId);
  }, [driverId]);

  const fetchDriver = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await getDriver(id);
      if (res.ok && res.data) {
        setDriver(res.data);
      } else {
        setDriver(null);
      }
    } catch (e) {
      console.error(e);
      setDriver(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateLocation = () => {
    if (!navigator.geolocation) {
      setLocStatus('error');
      setErrorMsg('הדפדפן שלך לא תומך במיקום');
      return;
    }

    setLocStatus('loading');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          if (!driverId) return;

          const res = await updateDriverLocation(driverId, latitude, longitude);
          if (res.ok) {
            setLocStatus('success');
            setTimeout(() => setLocStatus('idle'), 3000);
          } else {
            setLocStatus('error');
            setErrorMsg(res.error || 'שגיאה בעדכון שרת');
          }
        } catch (e) {
          setLocStatus('error');
          setErrorMsg('שגיאת תקשורת');
        }
      },
      (error) => {
        setLocStatus('error');
        setErrorMsg('נא לאשר גישה למיקום');
        console.error(error);
      }
    );
  };

  const doResetDebt = async () => {
    setConfirmOpen(false);
    try {
      const res = await clearDriverDebt(driverId!);
      if (res.ok) {
        setToast({ message: 'החוב אופס בהצלחה! ✅', type: 'success' });
        fetchDriver(driverId!);
      } else {
        setToast({ message: 'שגיאה באיפוס החוב: ' + res.error, type: 'error' });
      }
    } catch {
      setToast({ message: 'שגיאת תקשורת באיפוס החוב', type: 'error' });
    }
  };

  const handleRecheckVehicle = async () => {
    if (!driverId) return;
    setIsRecheckingVehicle(true);
    try {
      const res = await adminRecheckVehicle(driverId);
      if (res.ok && res.data?.vehicle) {
        const vehicle = res.data.vehicle;
        setDriver(current => current ? {
          ...current,
          vehicleCheckStatus: vehicle.status,
          vehicleStatus: vehicle.status,
          vehicleManufacturer: vehicle.manufacturer,
          vehicleModel: vehicle.model,
          vehicleYear: vehicle.year,
          vehicleType: vehicle.vehicleType,
          vehicleSeats: vehicle.seats,
          vehicleTestExpiry: vehicle.testExpiry,
          vehicleCancelled: vehicle.status === 'cancelled',
          vehicleCancelledDate: vehicle.cancelledDate,
          vehicleCheckedAt: vehicle.checkedAt
        } : current);
        setToast({ message: 'בדיקת הרכב עודכנה', type: 'success' });
      } else {
        setToast({ message: res.error || 'בדיקת הרכב נכשלה', type: 'error' });
      }
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : 'שגיאת תקשורת בבדיקת הרכב', type: 'error' });
    } finally {
      setIsRecheckingVehicle(false);
    }
  };

  const handleDriverStatus = async () => {
    if (!driver || !window.confirm(`האם ${driver.status === 'blocked' ? 'לשחרר' : 'לחסום'} את הנהג ${driver.driverName}?`)) return;
    const nextStatus = driver.status === 'blocked' ? 'active' : 'blocked';
    setIsUpdatingStatus(true);
    try {
      const res = await updateDriverStatus(driver.driverId, nextStatus);
      if (res.ok) {
        setDriver({ ...driver, status: nextStatus });
        setToast({ message: nextStatus === 'blocked' ? 'הנהג נחסם' : 'הנהג שוחרר', type: 'success' });
      } else {
        setToast({ message: res.error || 'עדכון סטטוס הנהג נכשל', type: 'error' });
      }
    } catch (error) {
      setToast({ message: error instanceof Error ? error.message : 'שגיאת תקשורת בעדכון הסטטוס', type: 'error' });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  if (isLoading) {
    return (
      <div className="admin-driver-details-page min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-600 w-10 h-10" />
      </div>
    );
  }

  if (!driver) {
    return (
      <div className="admin-driver-details-page min-h-screen flex items-center justify-center flex-col p-4">
        <h2 className="text-xl font-bold text-gray-800">נהג לא נמצא</h2>
        <Link to="/dashboard" className="admin-button-secondary mt-4 inline-flex min-h-11 items-center">חזרה ללוח הבקרה</Link>
      </div>
    );
  }

  return (
    <div className="admin-driver-details-page min-h-screen bg-slate-50 p-4">
      <div className="max-w-md mx-auto bg-white rounded-2xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 p-6 text-white relative">
          <Link
            to="/dashboard"
            className="absolute right-4 top-4 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
            aria-label="חזרה ללוח הבקרה"
            title="חזרה ללוח הבקרה"
          >
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
          <div className="w-24 h-24 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4 text-blue-600 shadow-inner">
            {driver.driverName ? <span className="text-3xl font-bold">{driver.driverName.charAt(0)}</span> : <User size={40} />}
          </div>
          <h1 className="text-2xl font-bold text-center">{driver.driverName}</h1>
          <p className="text-center text-slate-400 text-sm mt-1">{driver.driverId}</p>
        </div>

        {/* Info Grid */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 text-gray-700 p-3 bg-gray-50 rounded-lg">
            <Phone className="text-blue-500" size={20} />
            <span className="font-mono text-lg">{driver.phone}</span>
          </div>
          <div className="flex items-center gap-3 text-gray-700 p-3 bg-gray-50 rounded-lg justify-between">
            <div className="flex items-center gap-3">
              <Shield className="text-blue-500" size={20} />
              <span>{driver.licenseNumber}</span>
              <span>{driver.taxiPlateNumber}</span>
            </div>
            {driver.debt !== undefined && (
              <div className="text-left">
                <span className="text-[10px] block text-gray-400 font-bold">חוב נוכחי</span>
                <span className="font-mono font-bold text-red-600">₪{driver.debt}</span>
              </div>
            )}
          </div>
          {(driver.debt ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="admin-danger-button admin-danger-button--solid min-h-11 w-full px-4 rounded-xl font-bold text-sm transition"
            >
              אפס חוב נהג (₪{driver.debt ?? 0})
            </button>
          )}
          <div className="flex items-center gap-3 text-gray-700 p-3 bg-gray-50 rounded-lg">
            <MapPin className="text-blue-500" size={20} />
            <span>{driver.serviceArea}</span>
          </div>

          {driver.status === 'active' && (
            (hasVehicleFlag(driver.vehicleFlags, 'vehicle_cancelled') ||
              hasVehicleFlag(driver.vehicleFlags, 'vehicle_not_taxi')) && (
              <p role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-sm font-black text-red-900">
                הרכב מבוטל / לא מונית — בדוק את הרכב והחלט אם לחסום את הנהג.
              </p>
            )
          )}

          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-labelledby="admin-driver-vehicle-title">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="admin-driver-vehicle-title" className="flex items-center gap-2 font-black text-slate-900"><Car size={18} /> הרכב</h2>
              <button type="button" onClick={() => { void handleRecheckVehicle(); }} disabled={isRecheckingVehicle} className="admin-button-secondary inline-flex min-h-11 items-center gap-2 px-3 text-sm disabled:opacity-50">
                {isRecheckingVehicle ? <Loader2 className="animate-spin" size={16} /> : <RefreshCw size={16} />}
                בדוק מחדש
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <dt className="text-slate-500">לוחית</dt><dd className="font-bold text-slate-900">{driver.taxiPlateNumber || '—'}</dd>
              <dt className="text-slate-500">סוג רכב</dt><dd className="font-bold text-slate-900">{driver.vehicleType || '—'}</dd>
              <dt className="text-slate-500">יצרן</dt><dd className="font-bold text-slate-900">{driver.vehicleManufacturer || '—'}</dd>
              <dt className="text-slate-500">דגם</dt><dd className="font-bold text-slate-900">{driver.vehicleModel || '—'}</dd>
              <dt className="text-slate-500">שנה</dt><dd className="font-bold text-slate-900">{driver.vehicleYear || '—'}</dd>
              <dt className="text-slate-500">מספר מקומות</dt><dd className="font-bold text-slate-900">{driver.vehicleSeats ?? '—'}</dd>
              <dt className="text-slate-500">תוקף טסט</dt><dd className="font-bold text-slate-900">{formatVehicleDate(driver.vehicleTestExpiry)}</dd>
              <dt className="text-slate-500">מצב ביטול</dt><dd className="font-bold text-slate-900">{driver.vehicleCancelled === true || String(driver.vehicleCancelled || '').toLowerCase() === 'true' ? 'מבוטל' : 'לא מבוטל'}</dd>
              {driver.vehicleCancelledDate && <><dt className="text-slate-500">תאריך ביטול</dt><dd className="font-bold text-slate-900">{formatVehicleDate(driver.vehicleCancelledDate)}</dd></>}
              <dt className="text-slate-500">בדיקה אחרונה</dt><dd className="font-bold text-slate-900">{driver.vehicleCheckedAt || '—'}</dd>
              <dt className="text-slate-500">סטטוס בדיקה</dt><dd className={`font-bold ${
                driver.vehicleCheckStatus === 'verified' ? 'text-emerald-700'
                  : ['expired_test'].includes(String(driver.vehicleCheckStatus || '')) ? 'text-amber-800'
                    : ['cancelled', 'not_taxi', 'not_found'].includes(String(driver.vehicleCheckStatus || '')) ? 'text-red-700'
                      : 'text-slate-700'
              }`}>{vehicleStatusLabel(driver.vehicleCheckStatus)}</dd>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {driver.approvalSource === 'auto_vehicle' && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">אושר אוטומטית</span>}
              {driver.approvalSource === 'manual_admin' && <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-800">אושר ידנית</span>}
              {driver.vehicleFlags?.includes('duplicate_plate') && <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">לוחית כפולה</span>}
            </div>
          </section>
          <button type="button" onClick={() => { void handleDriverStatus(); }} disabled={isUpdatingStatus} className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 font-bold text-white disabled:opacity-50 ${driver.status === 'blocked' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}`}>
            {isUpdatingStatus ? <Loader2 size={18} className="animate-spin" /> : driver.status === 'blocked' ? <Unlock size={18} /> : <Ban size={18} />}
            {driver.status === 'blocked' ? 'שחרר נהג' : 'חסום נהג'}
          </button>

          <hr className="border-gray-100 my-4" />

          {/* Location Action */}
          <div className="text-center">
            <h3 className="font-bold text-gray-800 mb-2">עדכון סטטוס ומיקום</h3>
            <p className="text-sm text-gray-500 mb-4">לחץ כדי לשלוח את המיקום הנוכחי שלך למרכז הבקרה</p>

            <button
              type="button"
              onClick={handleUpdateLocation}
              disabled={locStatus === 'loading'}
              className={`w-full min-h-14 px-5 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition shadow-md ${locStatus === 'success' ? 'bg-green-600 text-white hover:bg-green-700' :
                locStatus === 'error' ? 'bg-red-500 text-white hover:bg-red-600' :
                  'admin-button-primary admin-primary-button'
                }`}
            >
              {locStatus === 'loading' && <Loader2 className="animate-spin" />}
              {locStatus === 'success' && 'המיקום עודכן בהצלחה!'}
              {locStatus === 'error' && (errorMsg || 'שגיאה')}
              {locStatus === 'idle' && <><Navigation />עדכן מיקום נוכחי</>}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmOpen}
        title={`איפוס חוב ₪${driver.debt ?? 0}`}
        message={`האם לאפס את חוב ${driver.driverName} בסך ₪${driver.debt ?? 0}? פעולה זו אינה הפיכה.`}
        onConfirm={doResetDebt}
        onClose={() => setConfirmOpen(false)}
        type="danger"
      />

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
};

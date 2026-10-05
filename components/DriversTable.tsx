import React from 'react';
import { Loader2, ShieldCheck, Phone, Car, Ban, Unlock, RefreshCw, HandCoins, CheckCircle, X } from 'lucide-react';
import { Driver } from '../types';
import { TableSkeleton, CardSkeleton } from './Skeleton';
import { updateDriverStatus, clearDriverDebt } from '../services/adminApi';
import { useNavigate } from 'react-router-dom';
import { ConfirmationModal } from './ConfirmationModal';

interface ConfirmationState {
  mode: 'toggle' | 'approve' | 'debt';
  driver: Driver | null;
}

interface DriversTableProps {
    drivers: Driver[];
    onDownloadReport: (driverId: string) => void;
    isGeneratingReport: string | null;
    isLoading?: boolean;
    onRefresh?: () => void;
    onActionToast?: (toast: { message: string; type: 'success' | 'error' | 'info' | 'warning' }) => void;
}

export const DriversTable: React.FC<DriversTableProps> = ({ drivers, onDownloadReport, isGeneratingReport, isLoading = false, onRefresh, onActionToast }) => {
    const navigate = useNavigate();
    const [actionLoading, setActionLoading] = React.useState<string | null>(null);
    const [driversState, setDriversState] = React.useState<Driver[]>(drivers);
    const [confirmation, setConfirmation] = React.useState<ConfirmationState>({ mode: 'toggle', driver: null });

    const requestConfirm = (mode: ConfirmationState['mode'], driver: Driver) => {
        setConfirmation({ mode, driver });
    };

    const handleConfirmAction = async () => {
        if (!confirmation.driver) return;
        const d = confirmation.driver;

        if (confirmation.mode === 'toggle') {
            const isCurrentlyBlocked = d.status === 'blocked';
            setActionLoading(d.driverId + '-status');
            setDriversState(prev => prev.map(driver => driver.driverId === d.driverId ? { ...driver, status: isCurrentlyBlocked ? 'active' : 'blocked' } : driver));
            const res = await updateDriverStatus(d.driverId, isCurrentlyBlocked ? 'active' : 'blocked');
            if (res.ok) {
                onActionToast?.({ message: `סטטוס הנהג עודכן בהצלחה ל-${isCurrentlyBlocked ? 'פעיל' : 'חסום'}`, type: 'success' });
                if (onRefresh) onRefresh();
            } else {
                setDriversState(prev => prev.map(driver => driver.driverId === d.driverId ? { ...driver, status: d.status } : driver));
                onActionToast?.({ message: "שגיאה בעדכון הסטטוס: " + (res.error || 'נסה שוב'), type: 'error' });
            }
            setActionLoading(null);
        } else if (confirmation.mode === 'approve') {
            setActionLoading(d.driverId + '-approve');
            setDriversState(prev => prev.map(driver => driver.driverId === d.driverId ? { ...driver, status: 'active' } : driver));
            const res = await updateDriverStatus(d.driverId, 'active');
            if (res.ok) {
                onActionToast?.({ message: 'הנהג אושר בהצלחה ✓', type: 'success' });
                if (onRefresh) setTimeout(() => onRefresh(), 1500);
            } else {
                setDriversState(prev => prev.map(driver => driver.driverId === d.driverId ? { ...driver, status: d.status } : driver));
                onActionToast?.({ message: 'שגיאה בהאשרה: ' + (res.error || 'נסה שוב'), type: 'error' });
            }
            setActionLoading(null);
        } else if (confirmation.mode === 'debt') {
            setActionLoading(d.driverId + '-debt');
            const res = await clearDriverDebt(d.driverId);
            if (res.ok) {
                onActionToast?.({ message: 'החוב אופס בהצלחה! 💸', type: 'success' });
                if (onRefresh) onRefresh();
            } else {
                onActionToast?.({ message: "שגיאה באיפוס: " + (res.error || 'נסה שוב'), type: 'error' });
            }
            setActionLoading(null);
        }
        setConfirmation({ mode: 'toggle', driver: null });
    };

    const getConfirmationMessage = () => {
        if (!confirmation.driver) return '';
        const d = confirmation.driver;
        switch (confirmation.mode) {
            case 'toggle':
                return `האם אתה בטוח שברצונך ${d.status === 'blocked' ? 'לשחרר' : 'לחסום'} את הנהג ${d.driverName}?`;
            case 'approve':
                return `האם אתה בטוח שברצונך לאשר את הנהג ${d.driverName}?`;
            case 'debt':
                return `האם לאפס את חוב העמלות של ${d.driverName}?`;
        }
    };

    React.useEffect(() => {
        setDriversState(drivers);
    }, [drivers]);
    if (isLoading) {
        return (
            <>
                <div className="hidden lg:block table-container p-4">
                    <TableSkeleton rows={5} cols={6} />
                </div>
                <div className="lg:hidden">
                    <CardSkeleton count={3} />
                </div>
            </>
        );
    }

    if (driversState.length === 0) {
        return (
            <div className="surface-card p-12 text-center">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Car className="text-slate-700" size={32} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">אין נהגים פעילים</h3>
                <p className="text-slate-500 text-sm">הוסף נהגים חדשים כדי להתחיל</p>
            </div>
        );
    }

    return (
        <>
            <div className="hidden lg:block overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1120px] text-sm text-right border-collapse">
                        <thead>
                            <tr className="bg-transparent border-b border-slate-100">
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">שם הנהג</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">טלפון</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">סטטוס</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">היום</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">סה"כ</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">הכנסה נטו</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">חוב למערכת</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">מסמכים</th>
                                <th className="px-6 py-6 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] text-center">פעולות</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {driversState.map(d => (
                                <tr key={d.driverId} className="transition-all hover:surface-card">
                                    <td className="px-6 py-6">
                                        <div 
                                            className="flex items-center gap-4 cursor-pointer group/name"
                                            onClick={() => navigate(`/driver/${d.driverId}`)}
                                        >
                                            <div className="w-12 h-12 rounded-[1.25rem] bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-700 font-black text-xl shadow-sm group-hover/name:border-indigo-200 group-hover/name:text-indigo-600 transition-all">
                                                {d.driverName?.[0]}
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="font-black text-slate-900 text-base group-hover/name:text-indigo-600 transition-colors">{d.driverName}</span>
                                                <span className="text-[10px] text-slate-500 font-black uppercase tracking-widest">{d.carType || 'מונית'}</span>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 font-mono text-slate-600 font-medium text-xs" dir="ltr">{d.phone}</td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                            d.status === 'active' 
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                                : d.status === 'blocked' 
                                                ? 'bg-rose-50 text-rose-800 border-rose-200' 
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}>
                                            <span className={`w-1.5 h-1.5 rounded-full ${
                                                d.status === 'active' ? 'bg-emerald-500' : d.status === 'blocked' ? 'bg-rose-500' : 'bg-amber-500'
                                            }`}></span>
                                            {d.status === 'active' ? 'מאושר' : d.status === 'blocked' ? 'חסום' : 'בהמתנה'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-slate-800 font-bold text-sm">{d.todayRides || 0}</td>
                                    <td className="px-6 py-4 text-slate-800 font-bold text-sm">{d.totalRides || 0}</td>
                                    <td className="px-6 py-4 font-bold text-emerald-700 text-base">₪{(d.totalRevenue || 0).toLocaleString()}</td>
                                    {/* Simulated Debt: 15% of total revenue if undefined */}
                                    <td className="px-6 py-4 font-bold text-rose-700 text-base">₪{d.debt !== undefined ? d.debt.toLocaleString() : Math.round((d.totalRevenue || 0) * 0.15).toLocaleString()}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-1.5">
                                            {[
                                                { label: 'ביטוח', expiry: d.insuranceExpiry },
                                                { label: 'רישיון', expiry: d.licenseExpiry },
                                                { label: 'רכב', expiry: d.carDocExpiry }
                                            ].map((doc, idx) => {
                                                const status = (() => {
                                                    if (!doc.expiry) return 'bg-slate-100 text-slate-600 border border-slate-200';
                                                    const days = Math.ceil((new Date(doc.expiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                                                    if (days <= 0) return 'bg-rose-50 text-rose-700 border border-rose-200';
                                                    if (days <= 30) return 'bg-amber-50 text-amber-800 border border-amber-200';
                                                    return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
                                                })();
                                                return (
                                                    <div key={idx} className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${status}`} title={`${doc.label}: ${doc.expiry || 'חסר'}`}>
                                                        {doc.label}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </td>
                                    <td className="px-6 py-6">
                                        <div className="flex items-center justify-center gap-2">
                                            {/* TASK 5: Approval button for pending/blocked drivers */}
                                             {(d.status === 'pending_approval' || d.status === 'pending' || d.status === 'unverified' || d.status === 'blocked') && (
                                                 <button
                                                     onClick={() => requestConfirm('approve', d)}
                                                     disabled={actionLoading === d.driverId + '-approve'}
                                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs transition-colors disabled:opacity-50 shadow-sm"
                                                    title="אשר נהג"
                                                >
                                                    {actionLoading === d.driverId + '-approve' ? <Loader2 size={16} className="animate-spin" /> : 'אשר ✓'}
                                                </button>
                                            )}
                                            <button
                                                onClick={() => requestConfirm('toggle', d)}
                                                disabled={actionLoading === d.driverId + '-status'}
                                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 text-xs font-semibold shadow-sm ${d.status === 'blocked' ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200'}`}
                                            >
                                                {actionLoading === d.driverId + '-status' ? <Loader2 size={16} className="animate-spin" /> : (d.status === 'blocked' ? <Unlock size={16} /> : <Ban size={16} />)}
                                                <span>{d.status === 'blocked' ? 'שחרר' : 'חסום'}</span>
                                            </button>
                                <button
                                    onClick={() => requestConfirm('debt', d)}
                                    disabled={actionLoading === d.driverId + '-debt'}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-amber-50 hover:text-amber-800 text-slate-700 border border-slate-200 rounded-lg transition-colors disabled:opacity-50 text-xs font-semibold"
                                            >
                                                {actionLoading === d.driverId + '-debt' ? <Loader2 size={16} className="animate-spin" /> : <HandCoins size={16} />}
                                                אפס חוב
                                            </button>
                                            <button
                                                onClick={() => onDownloadReport(d.driverId)}
                                                disabled={isGeneratingReport === d.driverId}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 text-xs font-semibold shadow-sm"
                                            >
                                                {isGeneratingReport === d.driverId ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                                                דוח חודשי
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="lg:hidden space-y-3 px-3 pb-6">
                {driversState.map(d => (
                    <div key={d.driverId} className="surface-card rounded-2xl p-4 shadow-sm border border-slate-200 relative overflow-hidden group">
                        <div className="flex items-center justify-between mb-4 relative z-10">
                            <div 
                                className="flex items-center gap-3 cursor-pointer group/mobile-name"
                                onClick={() => navigate(`/driver/${d.driverId}`)}
                            >
                                <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-700 font-black text-xl shadow-sm group-hover/mobile-name:border-indigo-200 group-hover/mobile-name:text-indigo-600 transition-all">
                                    {d.driverName?.[0]}
                                </div>
                                <div>
                                    <h3 className="font-black text-slate-900 text-lg tracking-tight group-hover/mobile-name:text-indigo-600 transition-colors">{d.driverName}</h3>
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className={`w-2 h-2 rounded-full ${d.status === 'active' ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-slate-400'}`}></span>
                                        <span className="text-[10px] text-slate-600 font-black uppercase tracking-widest">
                                            {d.status === 'active' ? 'Online' : 'Offline'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <button
                                onClick={() => onDownloadReport(d.driverId)}
                                disabled={isGeneratingReport === d.driverId}
                                className="inline-flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-indigo-500 to-indigo-600 text-white rounded-2xl transition-all disabled:opacity-50 shadow-lg shadow-indigo-500/25 hover:shadow-xl font-black"
                            >
                                {isGeneratingReport === d.driverId ? <Loader2 size={24} className="animate-spin" /> : <ShieldCheck size={24} />}
                                דוח חודשי
                            </button>
                        </div>

                        <div className="surface p-5 rounded-[1.5rem] border border-slate-100 col-span-2 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <Phone size={18} className="text-slate-500" />
                                <span className="text-slate-800 font-medium" dir="ltr">{d.phone}</span>
                            </div>
                            <a href={`tel:${d.phone}`} className="text-indigo-400 font-black text-xs uppercase tracking-widest">חייג</a>
                        </div>

                        <div className="surface p-5 rounded-[1.5rem] border border-slate-100 text-center transition-all hover:surface-card">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-widest mb-1">פעילות היום</p>
                            <p className="text-2xl font-black text-slate-900">{d.todayRides || 0}</p>
                        </div>
                        <div className="surface p-5 rounded-[1.5rem] border border-slate-100 text-center transition-all hover:surface-card">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-widest mb-1">סה"כ הכנסה</p>
                            <p className="text-xl font-bold text-emerald-700">₪{(d.totalRevenue || 0).toLocaleString()}</p>
                        </div>
                        <div className="surface p-5 rounded-[1.5rem] border border-slate-100 text-center flex flex-col items-center justify-center min-h-[80px]">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-widest mb-1">חוב עמלות</p>
                            <div className="flex items-center gap-2">
                                <p className="text-xl font-bold text-rose-700">₪{d.debt !== undefined ? d.debt.toLocaleString() : Math.round((d.totalRevenue || 0) * 0.15).toLocaleString()}</p>
                                <button onClick={() => requestConfirm('debt', d)} disabled={actionLoading === d.driverId + '-debt'} className="inline-flex items-center gap-2 px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl disabled:opacity-50 shadow-md shadow-amber-500/25 font-black">
                                    <HandCoins size={14} />
                                    אפס חוב
                                </button>
                            </div>
                        </div>
                        <div className="surface p-5 rounded-[1.5rem] border border-slate-100 text-center flex flex-col justify-center items-center min-h-[80px]">
                            <p className="text-[9px] text-slate-500 font-black uppercase tracking-widest mb-2">פעולות נהג</p>
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={() => requestConfirm('toggle', d)}
                                    disabled={actionLoading === d.driverId + '-status'}
                                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl transition-all disabled:opacity-50 font-black text-white ${d.status === 'blocked' ? 'bg-amber-500 hover:bg-amber-600 shadow-md shadow-amber-500/25' : 'bg-gradient-to-r from-primary-500 to-primary-600 shadow-lg shadow-primary-500/25 hover:shadow-xl'}`}
                                >
                                    {actionLoading === d.driverId + '-status' ? <Loader2 size={16} className="animate-spin" /> : (d.status === 'blocked' ? <Unlock size={16} /> : <Ban size={16} />)}
                                    <span>{d.status === 'blocked' ? 'שחרר' : 'חסום'}</span>
                                </button>
                                <button
                                    onClick={() => onDownloadReport(d.driverId)}
                                    disabled={isGeneratingReport === d.driverId}
                                    className="inline-flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-indigo-500 to-indigo-600 text-white rounded-xl transition-all disabled:opacity-50 shadow-md shadow-indigo-500/25 hover:shadow-lg font-black"
                                >
                                    {isGeneratingReport === d.driverId ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                                    דוח חודשי
                                </button>
                            </div>
                        </div>
                        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 blur-3xl -z-0"></div>
                    </div>
                ))}
            </div>

            <ConfirmationModal
                isOpen={!!confirmation.driver}
                title={
                    confirmation.mode === 'toggle'
                        ? confirmation.driver?.status === 'blocked'
                            ? 'שחרור נהג'
                            : 'חסימת נהג'
                        : confirmation.mode === 'approve'
                        ? 'אישור נהג'
                        : 'איפוס חוב'
                }
                message={getConfirmationMessage()}
                onConfirm={handleConfirmAction}
                onCancel={() => setConfirmation({ mode: 'toggle', driver: null })}
                type={confirmation.mode === 'toggle' && confirmation.driver?.status === 'blocked' ? 'success' : 'danger'}
            />
        </>
    );
};

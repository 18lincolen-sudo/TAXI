import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../store';
import {
  setOrdersLoading,
  setOrdersError,
  setActiveOrders,
  setHistoricalOrders,
  updateActiveOrder
} from '../store/slices/ordersSlice';
import {
  setActiveDrivers,
  setDriversLoading,
  setDriversError
} from '../store/slices/driversReducer';
import { setStatsData, setStatsLoading } from '../store/slices/statsSlice';
import { setSettingsData } from '../store/slices/settingsSlice';
import {
  Plus, RefreshCw, CheckCircle, Clock, AlertTriangle,
  DollarSign, Calendar, XCircle, Zap, UserX, UserPlus, ShieldCheck, Clipboard as ClipboardIcon, Car, MapPin, ChevronDown,
  LucideIcon, Timer, Sparkles, ArrowLeftRight, TrendingUp, BellRing
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getOrders,
  getDashboardStats,
  getSystemSettings,
  getDashboardBundle,
  generateMonthlyReport,
  doDailyMaintenance,
  getDailyReport,
  assignDriver,
  getMapData,
  checkDocumentExpiry,
  createOrder,
  getHeatmapData,
  compareIds,
  toCamelCase,
} from '../services/adminApi';
import { useSystemHealth } from '../services/systemHealthMonitor';
import { Order, Driver, DashboardStats, SystemSettings } from '../types';

// Properly imported components (formerly lazy)
import { StatsCards } from '../components/StatsCards';
import { SystemHealth } from '../components/SystemHealth';
import { DashboardHeader } from '../components/DashboardHeader';
import { OrdersTable } from '../components/OrdersTable';
import { DriversTable } from '../components/DriversTable';
import { Toast } from '../components/Toast';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { getStatusConfig } from '../config/statusConfig';

// Modals and heavy Map remain lazy to reduce initial chunk size
const AdminAnalytics = React.lazy(() => import('./AdminAnalytics').then(m => ({ default: m.AdminAnalytics })));
const LiveMap = React.lazy(() => import('../components/LiveMap').then(m => ({ default: m.LiveMap })));
const CreateOrderModal = React.lazy(() => import('../components/CreateOrderModal').then(m => ({ default: m.CreateOrderModal })));
const OrderDetailsModal = React.lazy(() => import('../components/OrderDetailsModal').then(m => ({ default: m.OrderDetailsModal })));
const AdminActivityChart = React.lazy(() => import('../components/AdminActivityChart').then(m => ({ default: m.AdminActivityChart })));
const QueueMonitor = React.lazy(() => import('../components/QueueMonitor').then(m => ({ default: m.QueueMonitor })));
import { getFirebaseInitStatus, isDbReady, isFirebaseSessionAuthenticated } from '../firebase-config';
import { auth, isAuthReady } from '../firebase-config';
import { onAuthStateChanged } from 'firebase/auth';
import { listenToDrivers, listenToActiveOrders, listenToAllOrderMessages, listenToSystemHealth, listenToStats, listenToSettings, listenToPassengerLocations } from '../services/firebase';





const TabButton: React.FC<{ active: boolean; onClick: () => void; label: string; icon: LucideIcon }> = ({ active, onClick, label, icon: Icon }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    data-tooltip={label}
    aria-pressed={active}
    className={`tab-pill admin-dashboard-tab ${active ? 'tab-pill-active' : ''}`}
  >
    <span className={`admin-dashboard-tab-icon ${active ? 'is-active' : ''}`} aria-hidden="true">
      <Icon size={17} />
    </span>
    {label}
  </button>
);

export const AdminDashboard: React.FC = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { result: systemHealth } = useSystemHealth();

  // Warm heavy dashboard views after the first paint. The modules remain lazy
  // for initial load, while navigation to analytics/map becomes immediate.
  useEffect(() => {
    const warm = () => {
      void import('./AdminAnalytics');
      void import('../components/LiveMap');
      void import('../components/CreateOrderModal');
    };
    const idle = window.setTimeout(warm, 1200);
    return () => window.clearTimeout(idle);
  }, []);

  // Request browser notification permission on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFirebaseInitError = () => {
      const status = getFirebaseInitStatus();
      setFirebaseError(status.error || 'שגיאת אתחול Firebase: שירות הנתונים אינו זמין.');
    };
    window.addEventListener('firebase-init-error', handleFirebaseInitError);
    return () => window.removeEventListener('firebase-init-error', handleFirebaseInitError);
  }, []);

  // Redux State
  const orders = useSelector((state: any) => state.orders.activeOrders as Order[]);
  const stats = useSelector((state: any) => state.stats.data as DashboardStats);
  const drivers = useSelector((state: any) => state.drivers.activeDrivers as Driver[]);
  const settings = useSelector((state: any) => state.settings.data as SystemSettings);
  const isLoading = useSelector((state: any) => (
    state.orders.isLoading || state.drivers.isLoading || state.stats.isLoading
  ));

  // Keep latest orders in ref for realtime listeners (avoid stale closure issues)
  const ordersRef = useRef<Order[]>([]);
  useEffect(() => {
    ordersRef.current = orders || [];
  }, [orders]);

  // Local UI State (Remaining)
  const lastFetchTimestamp = useRef<string | undefined>(undefined);
  const [isCreateOrderModalOpen, setIsCreateOrderModalOpen] = useState(false);
  const [mapData, setMapData] = useState<{ orders: Order[], drivers: Driver[] }>({ orders: [], drivers: [] });

  const [activeTab, setActiveTab] = useState<'orders' | 'drivers' | 'map' | 'heatmap' | 'scheduled' | 'analytics' | 'queues'>('orders');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [orderDriverFilter, setOrderDriverFilter] = useState('');
  const [selectedMapOrderId, setSelectedMapOrderId] = useState<string | null>(null);
  const [heatmapData, setHeatmapData] = useState<number[][]>([]);
  const [isFetchingHeatmap, setIsFetchingHeatmap] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState<string | null>(null);
  const [messageStatuses, setMessageStatuses] = useState<Record<string, Record<string, any>>>({});
  const [bridgeStatus, setBridgeStatus] = useState<{ online: boolean; last_heartbeat?: string }>({ online: false });

  const [expiryAlerts, setExpiryAlerts] = useState<any[]>([]);
  const [passengerLocations, setPassengerLocations] = useState<Record<string, any>>({});
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' | 'warning' } | null>(null);
  const [dashboardError, setDashboardError] = useState('');
  // GAS provides the canonical snapshot. Firebase enriches it with live
  // updates and must never block the dashboard from opening.
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const lastWhatsAppAlertState = useRef<string>('');

  // Notify the administrator as soon as any of the three WhatsApp accounts
  // drops. The bridge readiness contract is 503 in that state, while the
  // authenticated status payload still contains the role and QR details.
  useEffect(() => {
      if (!systemHealth?.ok || !systemHealth.data) return;
      const roles = systemHealth.data.userData?.roles || systemHealth.data.user_data?.roles || {};
      const roleLabels: Record<string, string> = { dispatcher: 'מערכת', driver: 'נהג', passenger: 'נוסע' };
      const disconnected = Object.keys(roleLabels).filter(role => roles[role]?.connected !== true);
      const state = disconnected.join(',') || 'ready';
      if (disconnected.length && state !== lastWhatsAppAlertState.current) {
        const names = disconnected.map(role => roleLabels[role]).join(', ');
        setToast({ message: `WhatsApp מנותק: ${names}. עבור להגדרות לסריקת QR.`, type: 'warning' });
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('התראת WhatsApp', { body: `החשבונות המנותקים: ${names}. יש לסרוק QR בהגדרות.` });
        }
      }
      lastWhatsAppAlertState.current = state;
  }, [systemHealth]);

  // AI State
  const [aiCommand, setAiCommand] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiBriefing, setAiBriefing] = useState<string | null>(null);
  const [isAiBriefingLoading, setIsAiBriefingLoading] = useState(false);

  // Smart Assign Modal State
  const [smartAssignOrderId, setSmartAssignOrderId] = useState<string | null>(null);
  const [smartAssignLoading, setSmartAssignLoading] = useState(false);

  // Modal Selection
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Period Selector State
  const [statsPeriod, setStatsPeriod] = useState<'today' | 'weekly' | 'monthly'>('today');

  // Daily report modal state
  const [isDailyReportModalOpen, setIsDailyReportModalOpen] = useState(false);
  const [isDailyReportLoading, setIsDailyReportLoading] = useState(false);

  // [FIX MAP] Sync mapData from live Redux state so the map updates in real-time
  // without waiting for manual fetchData() or GAS polling.
  useEffect(() => {
    if (activeTab !== 'map' && activeTab !== 'heatmap') return;
    setMapData(prev => ({
      ...prev,
      orders: (orders || []).filter(order => order != null),
      drivers: (drivers || []).filter(driver => driver != null),
    }));
  }, [activeTab, orders, drivers]);

  // [FIX F] Removed redundant setInterval polling — Firebase real-time listeners
  // already push live updates. The manual "רענן עכשיו" button remains for on-demand refresh.
  // This prevents double-loading the GAS backend every 60s alongside Firebase.
  useEffect(() => {
    setLastRefreshTime(new Date());
  }, []);
  const [lastRefreshTime, setLastRefreshTime] = useState<Date | null>(null);

  const handleDownloadReport = async (driverId: string) => {
    setIsGeneratingReport(driverId);
    const now = new Date();
    const res = await generateMonthlyReport({ driverId, month: now.getMonth() + 1, year: now.getFullYear() });
    if (res.ok && res.data) {
      const link = document.createElement('a');
      link.href = `data:application/pdf;base64,${res.data.pdfBase64}`;
      link.download = res.data.fileName;
      link.click();
      setToast({ message: `דו"ח חודשי הופק בהצלחה ✅`, type: 'success' });
    } else {
      // [FIX G] Replaced native alert() with Toast notification
      setToast({ message: 'שגיאה בהפקת הדו"ח: ' + (res.error || 'נסה שוב'), type: 'error' });
    }
    setIsGeneratingReport(null);
  };

  const handleDailyReport = () => {
    setIsDailyReportModalOpen(true);
  };

  const handleDailyMaintenance = async () => {
    setIsDailyReportLoading(true);
    try {
      const res = await doDailyMaintenance();
      setToast({
        message: res.ok ? 'תחזוקה יומית הושלמה בהצלחה' : 'שגיאה בתחזוקה: ' + (res.error || 'נסה שוב'),
        type: res.ok ? 'success' : 'error'
      });
    } catch (e: any) {
      setToast({
        message: 'שגיאה בתחזוקה: ' + (e?.message || 'נסה שוב'),
        type: 'error'
      });
    } finally {
      setIsDailyReportLoading(false);
    }
  };

  const confirmDailyReport = async () => {
    setIsDailyReportLoading(true);
    try {
      const res = await getDailyReport();
      if (res.ok && res.data) {
        setToast({
          message: `דוח יומי (${res.data.date}) — סה"כ הזמנות: ${res.data.orders_count}, סה"כ עמלות: ${res.data.total_commission} ${res.data.currency}`,
          type: 'info'
        });
      } else {
        setToast({
          message: 'שגיאה בהפקת הדו"ח: ' + (res.error || 'נסה שוב'),
          type: 'error'
        });
      }
    } catch (e: any) {
      setToast({
        message: 'שגיאה בהפקת הדו"ח: ' + (e?.message || 'נסה שוב'),
        type: 'error'
      });
    } finally {
      setIsDailyReportLoading(false);
      setIsDailyReportModalOpen(false);
    }
  };

  // --- Computed: Future rides scheduled >20 minutes from now ---
  const futureRides = React.useMemo(() => {
    if (!orders) return [];
    const now = Date.now();
    const TWENTY_MIN_MS = 20 * 60 * 1000;

    return orders.filter(o => {
      if (o.status === 'completed' || o.status === 'cancelled') return false;
      const pickup = o.pickupDatetime ? new Date(o.pickupDatetime).getTime() : 0;
      return pickup > 0 && (pickup - now) > TWENTY_MIN_MS;
    }).sort((a, b) => {
      const aTime = a.pickupDatetime ? new Date(a.pickupDatetime).getTime() : 0;
      const bTime = b.pickupDatetime ? new Date(b.pickupDatetime).getTime() : 0;
      return aTime - bTime; // nearest first
    });
  }, [orders]);

  const handleSmartAssign = async (orderId: string) => {
    if (smartAssignLoading) return; // Prevent double-clicks
    setSmartAssignOrderId(orderId);
    setSmartAssignLoading(true);

    const order = orders.find(o => String(o.orderId).trim().replace(/^TAXI-/, '').toLowerCase() === String(orderId).trim().replace(/^TAXI-/, '').toLowerCase());
    if (!order) {
      setToast({ message: 'הזמנה לא נמצאה', type: 'error' });
      setSmartAssignOrderId(null);
      setSmartAssignLoading(false);
      return;
    }

    // Filter available drivers (online + has location + not already assigned to an active ride)
    const activeRideDriverIds = new Set(
      (orders || [])
        .filter(o => {
          const s = (o.status || '').toLowerCase();
          return ['assigned', 'confirmed', 'on_route', 'arrived', 'in_progress', 'waiting_approval'].includes(s);
        })
        .map(o => o.driverId)
        .filter(Boolean)
    );
    const availableDrivers = (drivers || [])
      .filter(d => d.isOnline && d.lat && d.lng && !activeRideDriverIds.has(d.driverId));

    if (availableDrivers.length === 0) {
      setToast({ message: 'אין נהגים זמינים כרגע', type: 'warning' });
      setSmartAssignOrderId(null);
      setSmartAssignLoading(false);
      return;
    }

    // Calculate distance (Haversine approximation)
    const pickupLat = order.pickupLat || 0;
    const pickupLng = order.pickupLng || 0;

    const toRad = (deg: number) => deg * Math.PI / 180;
    const haversine = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const R = 6371;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    // Attach distances for AI, and keep fallback mechanism
    let bestFallbackDriver: Driver | null = null;
    let fallbackDist = Infinity;

    const driversWithContext = availableDrivers.map(d => {
       const dist = (pickupLat && pickupLng) ? haversine(pickupLat, pickupLng, d.lat!, d.lng!) : 0;
       if (pickupLat && pickupLng && dist < fallbackDist) {
         fallbackDist = dist;
         bestFallbackDriver = d;
       }
       return { ...d, distance: dist };
    });

    if (!bestFallbackDriver) {
        bestFallbackDriver = availableDrivers[0];
        fallbackDist = 0;
    }

    let finalDriverPhone = bestFallbackDriver.phone;
    let finalDriverName = bestFallbackDriver.driverName;
    let assignmentReason = `שיוך מבוסס מרחק (${fallbackDist.toFixed(1)} ק"מ)`;

    // AI Attempt
    try {
        const { aiRecommendDriver } = await import('../services/aiService');
        const aiRec = await aiRecommendDriver(order, driversWithContext);
        if (aiRec && aiRec.driverPhone) {
            const chosen = availableDrivers.find(d => String(d.phone) === String(aiRec.driverPhone));
            if (chosen) {
                finalDriverPhone = chosen.phone;
                finalDriverName = chosen.driverName;
                assignmentReason = `AI: ${aiRec.reason}`;
            }
        }
    } catch (err: any) {
        console.log("AI smart assign skipped/failed: ", err);
    }

    try {
      const res = await assignDriver({ orderId, phone: finalDriverPhone, driverName: finalDriverName });
      if (res.ok) {
        setToast({ message: `שובץ ${finalDriverName} 🎯 | ${assignmentReason}`, type: 'success' });
        fetchData(false);
      } else {
        setToast({ message: 'שגיאה: ' + (res.error || 'לא ניתן לשבץ'), type: 'error' });
      }
    } catch (e: any) {
      setToast({ message: 'שגיאה בשיבוץ', type: 'error' });
    }
    
    setSmartAssignOrderId(null);
    setSmartAssignLoading(false);
  };

  const fetchData = useCallback(async (isInitial = true, includeAuxiliary = true) => {
    let bundleSucceeded = false;
    if (isInitial) {
      dispatch(setOrdersLoading(true));
      dispatch(setStatsLoading(true));
      dispatch(setDriversLoading(true));
    }

    try {
      // Limit bundle fetch to 50 and specify 'active' explicitly to reduce GAS response payload
      const bundleRes = await getDashboardBundle(50, 'active');
      if (bundleRes.ok && bundleRes.data) {
        bundleSucceeded = true;
        const { orders: apiOrders, stats: apiStats, drivers: apiDrivers, settings: apiSettings } = bundleRes.data;
        if (apiOrders) dispatch(setActiveOrders(apiOrders));
        if (apiStats) dispatch(setStatsData(apiStats));
        if (apiDrivers) {
          const sorted = apiDrivers.filter(driver => driver != null).sort((a, b) => (b.totalRevenue || 0) - (a.totalRevenue || 0));
          dispatch(setActiveDrivers(sorted));
        }
        if (apiSettings) dispatch(setSettingsData(apiSettings));
        setLastRefreshTime(new Date());
        setDashboardError('');
      } else {
        setDashboardError(bundleRes.error || 'לא ניתן לטעון את תמונת מצב הניהול.');
      }
    } catch (e) {
      console.error('[fetchData] Bundle fetch error:', e);
      setDashboardError(e instanceof Error ? `טעינת נתוני הניהול נכשלה: ${e.message}` : 'טעינת נתוני הניהול נכשלה עקב שגיאת תקשורת.');
    } finally {
      if (isInitial) {
        dispatch(setOrdersLoading(false));
        dispatch(setStatsLoading(false));
        dispatch(setDriversLoading(false));
      }
      if (includeAuxiliary) {
        try {
          getMapData().then(mapRes => {
            if (mapRes.ok && mapRes.data) {
              setMapData({
                orders: Array.isArray(mapRes.data.orders) ? mapRes.data.orders.filter((order: Order | null) => order != null) : [],
                drivers: Array.isArray(mapRes.data.drivers) ? mapRes.data.drivers.filter((driver: Driver | null) => driver != null) : [],
              });
            }
            else setDashboardError(mapRes.error || 'לא ניתן לעדכן את נתוני המפה.');
          }).catch(error => {
            setDashboardError(error instanceof Error ? `עדכון המפה נכשל: ${error.message}` : 'עדכון המפה נכשל.');
          });
          checkDocumentExpiry().then(res => {
            if (res.ok && res.data) setExpiryAlerts(res.data);
            else setDashboardError(res.error || 'לא ניתן לבדוק את תוקף המסמכים.');
          }).catch(error => {
            setDashboardError(error instanceof Error ? `בדיקת המסמכים נכשלה: ${error.message}` : 'בדיקת המסמכים נכשלה.');
          });
        } catch (error) {
          setDashboardError(error instanceof Error ? error.message : 'טעינת נתוני עזר נכשלה.');
        }
      }
    }
    return bundleSucceeded;
  }, [dispatch]);

  const handleEditOrder = useCallback((orderId: string) => {
    setSelectedOrderId(orderId);
  }, []);

  const handleRefresh = useCallback(async () => {
    const refreshed = await fetchData(true);
    setToast(refreshed
      ? { message: 'עדכנתי את הנתונים', type: 'success' }
      : { message: 'רענון הנתונים נכשל. בדוק את הודעת השגיאה ונסה שוב.', type: 'error' });
  }, [fetchData]);

  // Filtered Stats Utility
  const currentView = React.useMemo(() => {
    const empty = { revenue: 0, orders: 0, commission: 0, chartData: [] as any[] };
    if (!stats) return empty;

    const periodData = {
      today: {
        revenue: stats.revenueToday ?? 0,
        orders: stats.ordersToday ?? 0,
        commission: stats.commissionToday ?? 0,
        chartData: (stats.dailyStats || []).slice(-7)
      },
      weekly: {
        revenue: stats.revenueWeekly ?? 0,
        orders: stats.ordersWeekly ?? 0,
        commission: stats.commissionWeekly ?? 0,
        chartData: (stats.dailyStats || []).slice(-7)
      },
      monthly: {
        revenue: stats.revenueMonthly ?? 0,
        orders: stats.ordersMonthly ?? 0,
        commission: stats.commissionMonthly ?? 0,
        chartData: (stats.dailyStats || [])
      }
    };
    return periodData[statsPeriod] || empty;
  }, [stats, statsPeriod]);


  const fetchHeatmap = useCallback(async () => {
    setIsFetchingHeatmap(true);
    try {
      const res = await getHeatmapData();
      if (res.ok && res.data) setHeatmapData(res.data);
    } catch (e) {
    } finally {
      setIsFetchingHeatmap(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'heatmap' && heatmapData.length === 0) {
      fetchHeatmap();
    }
  }, [activeTab, heatmapData.length, fetchHeatmap]);

    const unsubs = useRef<Record<string, (() => void) | undefined>>({});

  useEffect(() => {
    let isMounted = true;
    let listenersAttached = false;
    let firebaseBootstrapComplete = false;

    const attachFirebaseListeners = () => {
      if (!isMounted || listenersAttached) return;

      const fbStatus = getFirebaseInitStatus();
      const databaseReady = isDbReady();
      const sessionReady = isFirebaseSessionAuthenticated();
      if (fbStatus.status !== 'ready' || !databaseReady || !sessionReady) {
        // A missing Firebase user is expected while AdminApp is exchanging the
        // GAS session for a Firebase custom token. Wait for bootstrap completion
        // before surfacing the GAS fallback as a degraded live connection.
        if (!firebaseBootstrapComplete && fbStatus.status === 'ready' && databaseReady && !sessionReady) return;
        const reason = fbStatus.error || (!databaseReady
          ? 'Firebase Realtime Database עדיין אינו מאותחל.'
          : 'התחברות Firebase עדיין מתבצעת; נתוני GAS ממשיכים להיות זמינים.');
        console.warn('[AdminDashboard] Firebase live updates are not ready yet; continuing with GAS snapshot.', reason);
        setFirebaseError(reason);
        return;
      }

      listenersAttached = true;
      setFirebaseError(null);

    // Firebase is already part of the admin shell for the system status indicator.
    // Use the same static service module rather than creating a false lazy boundary.
    if (!isMounted) return;

      // Stats
      unsubs.current.stats = listenToStats((apiStats) => {
        if (!isMounted) return;
        dispatch(setStatsData(apiStats));
      });

      // Settings
      unsubs.current.settings = listenToSettings((apiSettings) => {
        if (!isMounted) return;
        dispatch(setSettingsData(apiSettings));
      });

      // Drivers
      unsubs.current.drivers = listenToDrivers((loadedDrivers) => {
        if (!isMounted) return;
        
        const now = Date.now();
        const HEARTBEAT_THRESHOLD = 2 * 60 * 1000; // 2 minutes stale limit

        // Filter out "ghost" drivers who are marked online but haven't sent a heartbeat recently
        const activeOnly = loadedDrivers.filter(d => {
          if (!d) return false;
          if (!d.isOnline) return false;
          // Support both timestamp and ISO string formats
          const lastActive = d.lastHeartbeat ? new Date(d.lastHeartbeat).getTime() : 0;
          return (now - lastActive) < HEARTBEAT_THRESHOLD;
        });

        dispatch(setActiveDrivers(activeOnly));
        setMapData(prev => ({ ...prev, drivers: activeOnly }));
      });

      // Active Orders
      unsubs.current.activeOrders = listenToActiveOrders((activeOrders) => {
        if (!isMounted) return;

        const now = Date.now();
        const CUTOFF_MS = 5 * 60 * 1000; // 5 minutes

        // 1. Update Orders Table (O(N) Merge)
        // Use latest orders from ref to avoid stale closures
        const nowOrders = [...ordersRef.current];
        const indexedOrders = new Map();

        // Index current orders by normalized ID for O(1) lookup
        nowOrders.forEach(o => {
          const clean = String(o.orderId).trim().replace(/^TAXI-/, '').toLowerCase();
          indexedOrders.set(clean, o);
        });

        let changed = false;
        activeOrders.forEach(rawOrder => {
          const order = toCamelCase(rawOrder) as Order;
          const clean = String(order.orderId).trim().replace(/^TAXI-/, '').toLowerCase();

          const existing = indexedOrders.get(clean);
          // Deep compare or just check basic fields
          if (!existing || existing.status !== order.status || existing.updatedAt !== order.updatedAt || existing.paymentCompleted !== order.paymentCompleted) {

            // [REAL-TIME TOAST NOTIFICATION FOR PAYMENTS]
            if (existing && existing.status !== 'waiting_approval' && order.status === 'waiting_approval') {
              const driverName = (order as any).driverName || 'נהג';
              const amount = (order as any).price || 'סכום לא ידוע';

              setToast({
                message: `${driverName} דיווח על העברת תשלום בסך ₪${amount}`,
                type: 'success'
              });

              if (window.Notification && window.Notification.permission === "granted") {
                new Notification("תשלום ממתין לאישור", {
                  body: `${driverName} דיווח על העברת תשלום בסך ₪${amount}`,
                  icon: '/vite.svg'
                });
              }
            }

            indexedOrders.set(clean, { ...(existing || {}), ...order });
            changed = true;
          }
        });

        if (changed) {
          const merged = Array.from(indexedOrders.values())
            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          dispatch(setActiveOrders(merged));
        }

        // 2. Update Live Map Data (Filter out old completed orders)
        const mapOrders = activeOrders
          .map(o => toCamelCase(o))
          .filter(o => {
            if (o.status === 'cancelled') return false;
            if (o.status === 'completed') {
              const updatedAt = o.updatedAt ? new Date(o.updatedAt).getTime() : 0;
              return (now - updatedAt) < CUTOFF_MS;
            }
            return true;
          }) as Order[];

        setMapData(prev => ({ ...prev, orders: mapOrders }));
      });

      // [PHASE II] Listen to Message ACK Statuses
      unsubs.current.messages = listenToAllOrderMessages((data) => {
        if (!isMounted) return;
        setMessageStatuses(data);
      });

      unsubs.current.health = listenToSystemHealth((status) => {
        if (!isMounted) return;
        setBridgeStatus(status);
      });

      // [PHASE III] Listen to Passenger Live Locations
      if (typeof listenToPassengerLocations === 'function') {
        unsubs.current.passengers = listenToPassengerLocations((data) => {
          if (!isMounted) return;
          if (data) setPassengerLocations(data);
        });
      }
    };

    // Sync tab with URL if needed
    const currentHash = window.location.hash.replace('#', '');
    if (currentHash === 'admin' || currentHash === '') setActiveTab('orders');
    else if (currentHash.includes('analytics')) setActiveTab('analytics');
    else if (currentHash.includes('heatmap')) setActiveTab('heatmap');
    else if (currentHash.includes('publish')) setActiveTab('heatmap');
    else if (currentHash === 'admin/drivers' || currentHash === 'drivers') setActiveTab('drivers');

    // Keep the GAS snapshot immediate, then attach Firebase both when already
    // authenticated and when AdminApp finishes its asynchronous token bootstrap.
    fetchData(true);
    const handleFirebaseBootstrapComplete = () => {
      firebaseBootstrapComplete = true;
      attachFirebaseListeners();
    };
    window.addEventListener('admin-firebase-bootstrap-complete', handleFirebaseBootstrapComplete);
    const unsubscribeAuth = isAuthReady()
      ? onAuthStateChanged(auth, user => {
          if (user) attachFirebaseListeners();
          else if (firebaseBootstrapComplete) attachFirebaseListeners();
        })
      : undefined;
    attachFirebaseListeners();

    return () => {
      isMounted = false;
      window.removeEventListener('admin-firebase-bootstrap-complete', handleFirebaseBootstrapComplete);
      if (unsubscribeAuth) unsubscribeAuth();

      Object.values(unsubs.current).forEach(unsub => {
        if (typeof unsub === 'function') unsub();
      });
    };
  }, [fetchData]);

  const liveOperationsOrders = mapData.orders.filter(
    order => !['completed', 'cancelled', 'failed', 'expired'].includes(order.status)
  );
  const waitingPaymentOrders = orders.filter(order =>
    order.status === 'waiting_approval' || String(order.paymentCompleted || '').toLowerCase() === 'waiting_approval'
  );
  const unassignedOrders = orders.filter(order =>
    !order.driverId && ['pending', 'broadcasted'].includes(order.status)
  );
  const healthRoles = systemHealth?.data?.userData?.roles || systemHealth?.data?.user_data?.roles || {};
  const whatsappHealthAvailable = Boolean(systemHealth?.data && Object.keys(healthRoles).length);
  const disconnectedRoleNames = ([
    ['dispatcher', 'מערכת'], ['driver', 'נהג'], ['passenger', 'נוסע']
  ] as const).filter(([role]) => whatsappHealthAvailable && healthRoles[role]?.connected !== true).map(([, label]) => label);
  const openOrdersWithStatus = (status = '') => {
    setOrderStatusFilter(status);
    setOrderDriverFilter('');
    setActiveTab('orders');
  };
  const openUnassignedOrders = () => {
    setOrderStatusFilter('');
    setOrderDriverFilter('unassigned');
    setActiveTab('orders');
  };

  return (
    <div className="admin-dashboard-page min-h-screen bg-slate-50 relative font-sans selection:bg-indigo-500 selection:text-slate-900" dir="rtl">
      <div className="mx-auto w-full max-w-[1580px] px-4 sm:px-6 lg:px-8 py-4">
        {/* Firebase Initialization System Error Alert */}
        {firebaseError && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 flex items-center gap-3 shadow-sm" dir="rtl">
            <Clock className="w-6 h-6 text-amber-600 shrink-0" />
            <div className="flex-1">
              <div className="font-bold">עדכונים חיים מתחברים</div>
              <div className="text-xs text-amber-800 mt-0.5">{firebaseError}</div>
            </div>
          </div>
        )}
        {dashboardError && (
          <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-950 shadow-sm sm:flex-row sm:items-center sm:justify-between" role="alert" dir="rtl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
              <div><p className="font-bold">חלק מנתוני הניהול אינם זמינים</p><p className="mt-1 text-sm">{dashboardError}</p></div>
            </div>
            <button type="button" onClick={() => { void handleRefresh(); }} disabled={isLoading} className="admin-button-secondary inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-4 disabled:opacity-60">
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} /> נסה שוב
            </button>
          </div>
        )}

        {/* Live Operational Ticker */}
        <div className="sticky top-4 z-20 mb-5 sm:mb-10 admin-card" dir="rtl">
          <div className="grid grid-cols-2 gap-2 py-2 px-3 sm:flex sm:flex-wrap sm:gap-3 sm:py-3 sm:px-6 sm:items-center sm:justify-start min-w-0">
            <div className="col-span-2 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-wide sm:col-span-1 sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-widest sm:gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.5)] animate-pulse"></span>
              סיסטם אונליין ({new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })})
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-amber-50 px-2 py-2 text-[10px] font-black text-amber-600 uppercase tracking-wide sm:min-w-[140px] sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-widest sm:gap-3">
              <Car size={16} /> נהגים בזמן אמת: <span className="text-slate-900 text-sm">{mapData?.drivers?.filter(d => d.lat && d.lng)?.length || 0}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-indigo-50 px-2 py-2 text-[10px] font-black text-indigo-600 uppercase tracking-wide sm:min-w-[180px] sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-widest sm:gap-3">
              <ClipboardIcon size={16} /> הזמנות פעילות: <span className="text-slate-900 text-sm">{mapData?.orders?.filter(o => o.status !== 'completed' && o.status !== 'cancelled')?.length || 0}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-emerald-50 px-2 py-2 text-[10px] font-black text-emerald-700 uppercase tracking-wide sm:min-w-[160px] sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-widest sm:gap-3">
              <DollarSign size={16} /> מחזור יומי: <span className="text-slate-900 text-sm">₪{stats?.revenueToday || 0}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-rose-50 px-2 py-2 text-[10px] font-black text-rose-600 uppercase tracking-wide sm:min-w-[160px] sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-widest sm:gap-3">
              <MapPin size={16} /> נוסעים בלייב: <span className="text-slate-900 text-sm">{Object.keys(passengerLocations).length}</span>
            </div>
          </div>
        </div>

        <section className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-labelledby="admin-attention-title">
          <h2 id="admin-attention-title" className="sr-only">פריטים הדורשים תשומת לב</h2>
          <button type="button" onClick={() => openOrdersWithStatus('__waiting_payment__')} className="flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-right transition hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
            <span className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><AlertTriangle size={21} /></span>
              <span><span className="block font-bold text-amber-950">תשלומים לאישור</span><span className="text-xs text-amber-800">מעבר להזמנות שממתינות לאישור תשלום</span></span>
            </span>
            <span className="text-2xl font-black text-amber-900">{waitingPaymentOrders.length}</span>
          </button>
          <button type="button" onClick={openUnassignedOrders} className="flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-4 text-right transition hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700">
            <span className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-800"><UserX size={21} /></span>
              <span><span className="block font-bold text-indigo-950">הזמנות ללא נהג</span><span className="text-xs text-indigo-800">הזמנות שממתינות לשיבוץ</span></span>
            </span>
            <span className="text-2xl font-black text-indigo-900">{unassignedOrders.length}</span>
          </button>
          <button type="button" onClick={() => navigate('/settings')} className={`flex min-h-20 items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-right transition focus-visible:outline focus-visible:outline-2 ${disconnectedRoleNames.length ? 'border-rose-300 bg-rose-50 hover:bg-rose-100 focus-visible:outline-rose-700' : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 focus-visible:outline-emerald-700'}`}>
            <span className="flex items-center gap-3">
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${disconnectedRoleNames.length ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                {disconnectedRoleNames.length ? <AlertTriangle size={21} /> : <CheckCircle size={21} />}
              </span>
              <span>
                <span className="block font-bold text-slate-950">{disconnectedRoleNames.length ? 'חיבור WhatsApp דורש בדיקה' : 'חיבורי WhatsApp'}</span>
                <span className="text-xs text-slate-700">{disconnectedRoleNames.length ? `מנותק: ${disconnectedRoleNames.join(', ')}` : whatsappHealthAvailable ? 'כל החשבונות מחוברים' : 'סטטוס החיבור אינו זמין כרגע'}</span>
              </span>
            </span>
            <span className={`text-sm font-bold ${disconnectedRoleNames.length ? 'text-rose-800' : whatsappHealthAvailable ? 'text-emerald-800' : 'text-slate-700'}`}>{disconnectedRoleNames.length ? 'בדיקה' : whatsappHealthAvailable ? 'תקין' : 'לא ידוע'}</span>
          </button>
        </section>

        <DashboardHeader
        statsPeriod={statsPeriod}
        setStatsPeriod={setStatsPeriod}
        settings={settings}
        handleDailyReport={handleDailyReport}
        handleRefresh={handleRefresh}
        isLoading={isLoading}
        setIsCreateOrderModalOpen={setIsCreateOrderModalOpen}
      />

      <StatsCards stats={stats} currentView={currentView} statsPeriod={statsPeriod} onOpenOrders={openOrdersWithStatus} />

        {/* AI Smart Command Box */}

        <div className="mb-8 grid grid-cols-1 xl:grid-cols-[1.5fr_auto] gap-4 min-w-0" dir="rtl">
          <form onSubmit={async (e) => {
              e.preventDefault();
              if(!aiCommand) return;
              setIsAiLoading(true);
              try {
                  const data = await import('../services/aiService').then(m => m.aiParseOrder(aiCommand));
                  setAiCommand('');
                  const passengerPhone = (data.passengerPhone || '').replace(/[^0-9+]/g, '');
                  const pickupAddress = (data.pickupLocation || '').slice(0, 200);
                  const destinationAddress = (data.destination || '').slice(0, 200);
                  const passengerName = (data.passengerName || 'לא סופק').slice(0, 50);
                  const passengers = Math.min(Math.max(data.passengers || 1, 1), 8);

                  if (passengerPhone.length < 9) {
                      setToast({ message: 'מספר טלפון לא תקין: חובה להזין מספר בן 9 ספרות לפחות', type: 'error' });
                      return;
                  }
                  if (!pickupAddress || !destinationAddress) {
                      setToast({ message: 'חסר כתובת איסוף או יעד', type: 'error' });
                      return;
                  }

                  const payload = {
                      passengerPhone,
                      pickupAddress,
                      destinationAddress,
                      passengerName,
                      passengers,
                      vehicleType: "regular",
                  };
                  const res = await createOrder(payload);
                  if(res.ok) {
                      setToast({ message: "הזמנה נוצרה בהצלחה ע״י AI! 🤖", type: 'success' });
                      fetchData(false);
                  } else {
                      setToast({ message: "שגיאה ביצירת נסיעה: " + res.error, type: 'error' });
                  }
              } catch(e: any) {
                  setToast({ message: e.message || 'שגיאה בפענוח AI', type: 'error' });
              } finally {
                  setIsAiLoading(false);
              }
          }} className="flex flex-col sm:flex-row items-center gap-3 admin-card w-full">
              <div className="flex items-center justify-center rounded-2xl bg-slate-100/90 p-3 shrink-0 dark:bg-slate-800/60">
                <Sparkles className="text-indigo-400" size={24} />
              </div>
              <input 
                  type="text" 
                  value={aiCommand}
                  onChange={e => setAiCommand(e.target.value)}
                  disabled={isAiLoading}
                  placeholder="פקודת AI: 'קח את יוסי מדיזנגוף לנתבג עכשיו 0541234567'"
                  className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 text-slate-900 placeholder-slate-500 focus:outline-none focus:ring-0 font-medium w-full"
              />
              <button 
                  type="submit" 
                  disabled={isAiLoading || !aiCommand}
                  className="admin-button-primary w-full sm:w-auto"
              >
                  {isAiLoading ? <RefreshCw className="animate-spin" size={18}/> : 'שגר'}
              </button>
          </form>

          <button 
              onClick={async () => {
                  setIsAiBriefingLoading(true);
                  try {
                      const msg = await import('../services/aiService').then(m => 
                          m.aiGenerateDailyBrief(stats, orders.length, drivers.filter((d: any) => d.isOnline).length)
                      );
                      setAiBriefing(msg);
                  } catch(e:any) {
                      setToast({ message: e.message || 'שגיאת AI', type: 'error' });
                  } finally {
                      setIsAiBriefingLoading(false);
                  }
              }}
              disabled={isAiBriefingLoading}
              className="admin-button-primary w-full xl:w-auto"
          >
               {isAiBriefingLoading ? <RefreshCw className="animate-spin" size={20}/> : <Sparkles size={20} />}
               סיכום מנהלים
          </button>
        </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <button onClick={handleRefresh} className="admin-button-secondary w-full rounded-lg py-4 font-black text-sm">רענן עכשיו</button>
        <button onClick={() => setActiveTab('drivers')} className="admin-button-secondary w-full rounded-lg py-4 font-black text-sm">צי הנהגים</button>
        <button onClick={handleDailyReport} className="admin-button-primary w-full rounded-lg py-4 font-black text-sm">דוח יומי</button>
        <button onClick={handleDailyMaintenance} className="admin-button-secondary w-full rounded-lg py-4 font-black text-sm">תחזוקה יומית</button>
        <div className="w-full rounded-lg bg-white border border-slate-200 p-4 text-slate-700 shadow-sm">
          <div className="text-[10px] uppercase tracking-[0.25em] font-bold mb-2 text-slate-400">עדכון אחרון</div>
          <div className="text-lg font-black">{lastRefreshTime ? lastRefreshTime.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : 'טרם רענן'}</div>
          <div className="text-xs text-slate-500 mt-1">עדכון זמן אמת פעיל (Firebase)</div>
        </div>
      </div>

      <nav aria-label="אזורי מערכת הניהול" className="mb-8 mt-12 flex items-center justify-start gap-3 overflow-x-auto border-b border-slate-200 pb-4" dir="rtl">
        <TabButton active={activeTab === 'orders'} onClick={() => setActiveTab('orders')} label="ניהול משלוחים" icon={ClipboardIcon} />
        <TabButton active={activeTab === 'scheduled'} onClick={() => setActiveTab('scheduled')} label={`תור עתידי (${futureRides.length})`} icon={Timer} />
        <TabButton active={activeTab === 'drivers'} onClick={() => setActiveTab('drivers')} label="צי נהגים" icon={Car} />
        <TabButton active={activeTab === 'map'} onClick={() => setActiveTab('map')} label="מפה חיה" icon={MapPin} />
        <TabButton active={activeTab === 'heatmap'} onClick={() => setActiveTab('heatmap')} label="מוקדי ביקוש" icon={Zap} />
        <TabButton active={activeTab === 'analytics'} onClick={() => setActiveTab('analytics')} label="אנליטיקה" icon={TrendingUp} />
        <TabButton active={activeTab === 'queues'} onClick={() => setActiveTab('queues')} label="תורי הודעות" icon={BellRing} />
      </nav>

      {activeTab === 'orders' && (
        <div className="dashboard-panel animate-in fade-in slide-in-from-bottom-6 duration-700 mb-20 relative">
          <div className="p-8 border-b border-slate-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3">
                <span className="w-1.5 h-6 bg-primary-500 rounded-full"></span>
                ניהול הזמנות אחרונות
              </h3>
              <p className="text-slate-500 text-sm font-medium mt-2">מציג נתוני אמת מכל המקורות</p>
            </div>
            <div className="flex items-center gap-4">
              {/* Filters can go here if needed in future */}
            </div>
          </div>
          <div className="relative z-10 transition-all">
            <OrdersTable
              orders={orders}
              isLoading={isLoading}
              onEdit={handleEditOrder}
              onRefresh={handleRefresh}
              stationPaymentPhone={settings.stationPaymentPhone || settings['STATION_PAYMENT_PHONE']}
              messageStatuses={messageStatuses}
              initialStatusFilter={orderStatusFilter}
              onStatusFilterChange={setOrderStatusFilter}
              initialDriverFilter={orderDriverFilter}
              onDriverFilterChange={setOrderDriverFilter}
            />
          </div>

          <div className="mt-6 mb-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Car size={20} /></div>
              <div>
                <h3 className="font-black text-slate-900">{ "\u05e6\u05d9 \u05d4\u05e0\u05d4\u05d2\u05d9\u05dd" }</h3>
                <p className="text-xs text-slate-500">{drivers.filter(d => d.isOnline).length} { "\u05d6\u05de\u05d9\u05e0\u05d9\u05dd \u05de\u05ea\u05d5\u05da" } {drivers.length}</p>
              </div>
            </div>
            <button onClick={() => setActiveTab('drivers')} className="mt-3 w-full rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 sm:mt-0 sm:w-auto">
              { "\u05e4\u05ea\u05d9\u05d7\u05ea \u05e8\u05e9\u05d9\u05de\u05ea \u05d4\u05e0\u05d4\u05d2\u05d9\u05dd" }
            </button>
          </div>

          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/5 blur-[100px] -z-0"></div>

          {stats && stats.dailyStats && stats.dailyStats.length > 0 && (
            <div className="space-y-6 mb-10">
              <div className="dashboard-panel p-6">
                <SystemHealth currentView={currentView} bridgeStatus={bridgeStatus} />
              </div>

              <div className="dashboard-panel p-6">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                  <h3 className="text-xl font-black text-slate-900 flex items-center gap-3 tracking-tight">
                    <span className="w-2 h-8 bg-primary-500 rounded-full"></span>
                    מגמות פעילות והכנסה
                  </h3>
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest border border-slate-200 px-3 py-2 rounded-xl">7 ימים אחרונים</div>
                </div>
                <div className="h-[260px] md:h-[300px] w-full relative">
                  <React.Suspense fallback={<div className="flex h-full items-center justify-center text-sm font-bold text-slate-500">טוען גרף...</div>}>
                    <AdminActivityChart data={currentView.chartData} />
                  </React.Suspense>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="transition-all">
        {activeTab === 'scheduled' && (
          <div className="dashboard-panel animate-in fade-in slide-in-from-bottom-4 duration-500 mb-20">
            <div className="p-6 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-2xl font-black text-slate-900 flex items-center gap-3">
                <span className="w-1.5 h-6 bg-warning rounded-full"></span>
                תור נסיעות עתידיות
              </h3>
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                {futureRides.length} נסיעות מתוכננות
              </div>
            </div>
            <div className="p-6">
              {futureRides.length === 0 ? (
                <div className="text-center py-16 text-slate-500">
                  <Timer size={48} className="mx-auto mb-4 text-slate-600" />
                  <p className="font-black text-lg">אין נסיעות מתוכננות</p>
                  <p className="text-xs mt-2">נסיעות המתוכננות ליותר מ-20 דקות מעכשיו יופיעו כאן</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {futureRides.map(ride => {
                    const pickupTime = ride.pickupDatetime ? new Date(ride.pickupDatetime) : null;
                    const minutesUntil = pickupTime ? Math.round((pickupTime.getTime() - Date.now()) / 60000) : 0;
                    const hoursUntil = Math.floor(minutesUntil / 60);
                    const minsLeft = minutesUntil % 60;

                    return (
                      <div key={ride.orderId} className="bg-slate-50 p-6 rounded-[2rem] border border-slate-200 hover:border-warning/30 transition-all group">
                        <div className="flex justify-between items-center mb-4">
                          <div className="flex items-center gap-3">
                            <span className="text-[10px] text-slate-500 font-black tracking-widest uppercase">#{ride.orderId}</span>
                            <span className="px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
                              {ride.driverName ? 'משובץ' : 'ממתין לשיבוץ'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 bg-slate-100 px-4 py-2 rounded-xl border border-slate-200">
                            <Clock size={14} className="text-warning" />
                            <span className="text-sm font-black text-slate-900">
                              {hoursUntil > 0 ? `${hoursUntil} שעות ${minsLeft} דק'` : `${minutesUntil} דק'`}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-start gap-4 mb-4">
                          <div className="flex flex-col items-center gap-1 mt-1.5">
                            <div className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20"></div>
                            <div className="w-px h-8 bg-slate-200"></div>
                            <div className="w-3 h-3 rounded-full bg-primary-500 ring-4 ring-primary-500/20"></div>
                          </div>
                          <div className="flex-1">
                            <p className="font-black text-slate-900 text-base">{ride.pickupAddress}</p>
                            <p className="text-sm text-slate-500 font-medium mt-2">{ride.destinationAddress}</p>
                          </div>
                          <div className="text-left shrink-0">
                            <p className="text-2xl font-black text-[#FACC15]">₪{ride.price}</p>
                            <p className="text-[10px] text-slate-500 font-bold mt-1">
                              {pickupTime?.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                          <div className="text-xs text-slate-500">
                            {ride.driverName ? (
                              <span className="flex items-center gap-2">
                                <Car size={14} className="text-warning" /> נהג: <span className="text-slate-900 font-black">{ride.driverName}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-orange-400">
                                <AlertTriangle size={14} aria-hidden="true" />
                                נדרש שיבוץ נהג
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSmartAssign(ride.orderId)}
                              disabled={smartAssignLoading && smartAssignOrderId === ride.orderId}
                              className="btn-accent text-slate-900 px-5 py-2.5 rounded-xl font-black text-xs hover:from-yellow-500 hover:to-yellow-600 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-50"
                            >
                              {smartAssignLoading && smartAssignOrderId === ride.orderId ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : (
                                <Sparkles size={14} />
                              )}
                              שיבוץ חכם
                            </button>
                            <button
                              onClick={() => handleEditOrder(ride.orderId)}
                              className="bg-slate-100 text-slate-900 px-4 py-2.5 rounded-xl font-black text-xs hover:bg-slate-200 transition-all border border-slate-200 flex items-center gap-2"
                            >
                              <ArrowLeftRight size={14} /> פרטים
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'analytics' && <AdminAnalytics />}
        {activeTab === 'queues' && <React.Suspense fallback={<div className="p-10 text-center">טוען ניטור תורים...</div>}><QueueMonitor /></React.Suspense>}

        {activeTab === 'drivers' && (
          <div className="dashboard-panel animate-in fade-in slide-in-from-bottom-4 duration-500 mb-20">
            <div className="p-6 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-2xl font-black text-slate-900 flex items-center gap-3">
                <span className="w-1.5 h-6 bg-warning rounded-full"></span>
                ביצועי צי הנהגים
              </h3>
              <div className="flex items-center gap-4">
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">סה"כ {drivers.length} נהגים</div>
                <Link
                  to="/manual-add-driver"
                  className="admin-button-primary min-h-11 inline-flex items-center gap-2 text-sm no-underline"
                >
                  <UserPlus size={18} />
                  הוספת נהג
                </Link>
              </div>
            </div>
            <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm">
              <DriversTable
                drivers={drivers}
                onDownloadReport={handleDownloadReport}
                isGeneratingReport={isGeneratingReport}
                isLoading={isLoading}
                onRefresh={handleRefresh}
                onActionToast={setToast}
              />
            </div>
          </div>
        )}

        {activeTab === 'map' && (
          <React.Suspense fallback={<div className="h-64 flex items-center justify-center admin-card text-slate-900">טוען מפה...</div>}>
            <section className="live-operations overflow-hidden rounded-xl border border-white/10 bg-midnight-900" aria-labelledby="live-operations-title">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
                <div>
                  <h2 id="live-operations-title" className="text-lg font-semibold text-text-primary">תפעול בזמן אמת</h2>
                  <p className="mt-1 text-sm text-text-muted">נסיעות פעילות ומיקומי נהגים</p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
                  <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                  LIVE
                </span>
              </header>

              <div className="grid grid-cols-1 xl:grid-cols-12">
                <aside className="border-b border-white/10 xl:col-span-4 xl:border-b-0 xl:border-l" aria-label="נסיעות פעילות">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-4 sm:px-5">
                    <h3 className="text-sm font-semibold text-text-primary">נסיעות פעילות</h3>
                    <span className="rounded-full bg-midnight-700 px-2.5 py-1 text-xs font-medium text-text-secondary">
                      {liveOperationsOrders.length}
                    </span>
                  </div>
                  <div className="max-h-[280px] space-y-2 overflow-y-auto p-3 xl:max-h-[calc(100vh-370px)] xl:min-h-[420px]">
                    {liveOperationsOrders.length === 0 ? (
                      <div className="flex min-h-48 flex-col items-center justify-center px-5 text-center">
                        <Car size={28} className="mb-3 text-text-muted" aria-hidden="true" />
                        <p className="text-sm font-medium text-text-primary">אין נסיעות פעילות</p>
                        <p className="mt-1 text-xs text-text-muted">נסיעות פעילות יופיעו כאן בזמן אמת.</p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('orders')}
                          className="mt-4 min-h-11 rounded-md border border-white/10 px-4 text-sm font-medium text-text-secondary transition-colors hover:bg-midnight-800"
                        >
                          מעבר להזמנות
                        </button>
                      </div>
                    ) : liveOperationsOrders.map(order => {
                      const status = getStatusConfig(order.status);
                      return (
                        <article
                          key={order.orderId}
                          className={`w-full rounded-lg border p-4 text-right transition-colors ${selectedMapOrderId === String(order.orderId) ? 'border-indigo-400 bg-indigo-950/60 ring-1 ring-indigo-400/40' : 'border-white/10 bg-midnight-800'}`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedMapOrderId(String(order.orderId))}
                            className="w-full rounded text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"
                            aria-pressed={selectedMapOrderId === String(order.orderId)}
                            aria-label={`הדגשת הזמנה ${order.orderId} במפה, ${status.label}`}
                          >
                            <span className="mb-3 flex items-center justify-between gap-3">
                              <span className="font-mono text-sm font-semibold text-text-primary" dir="ltr">#{order.orderId}</span>
                              <span className="inline-flex items-center gap-2 text-xs text-text-secondary">
                                <span className={`h-2 w-2 rounded-full ${status.dotColor}`} aria-hidden="true" />
                                {status.label}
                              </span>
                            </span>
                            <span className="block truncate text-sm font-medium text-text-primary">{order.customerName || 'נוסע'}</span>
                            <span className="mt-1 block truncate text-xs text-text-muted">{order.driverName || 'ממתין לשיוך נהג'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditOrder(order.orderId)}
                            className="mt-3 min-h-11 rounded-md border border-white/10 px-3 text-xs font-semibold text-text-secondary transition hover:bg-midnight-700 hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"
                          >
                            ניהול הזמנה
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </aside>

                <div className="relative min-h-[420px] xl:col-span-8 xl:min-h-[calc(100vh-280px)]">
                  <LiveMap
                    orders={mapData.orders}
                    drivers={mapData.drivers}
                    passengers={Object.values(passengerLocations)}
                    globalMode={true}
                    apiKey={settings.googleMapsApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || settings['GOOGLE_MAPS_API_KEY']}
                    heatmapData={heatmapData}
                    showHeatmap={false}
                    onSmartAssignClick={handleSmartAssign}
                    selectedOrderId={selectedMapOrderId}
                    onOrderSelect={setSelectedMapOrderId}
                    className="h-full min-h-[420px] w-full"
                  />
                  <div className="absolute left-4 top-4 z-[1000] flex gap-2 sm:left-6 sm:top-6">
                    <div className="rounded-lg border border-white/10 bg-midnight-900/95 px-3 py-2 backdrop-blur">
                      <span className="block text-xs text-text-muted">נסיעות פעילות</span>
                      <span className="text-lg font-semibold text-text-primary">{liveOperationsOrders.length}</span>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-midnight-900/95 px-3 py-2 backdrop-blur">
                      <span className="block text-xs text-text-muted">נהגים מחוברים</span>
                      <span className="text-lg font-semibold text-text-primary">{mapData.drivers.filter(d => d.lat && d.lng).length}</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </React.Suspense>
        )}

        {activeTab === 'heatmap' && (
          <React.Suspense fallback={<div className="h-64 flex items-center justify-center bg-slate-900 rounded-3xl animate-pulse text-white">מנתח אזורי ביקוש...</div>}>
            <div className="card h-[calc(100vh-280px)] min-h-[500px] overflow-hidden border-none shadow-2xl relative">
              <LiveMap
                orders={[]}
                drivers={mapData.drivers}
                globalMode={true}
                heatmapData={heatmapData}
                showHeatmap={true}
              />
              {/* Heatmap Floating HUD */}
              <div className="absolute top-6 right-6 z-[1000] flex flex-col gap-3">
                <div className="admin-card p-4 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500 font-black uppercase tracking-widest">מפת אזורי ביקוש</span>
                  <span className="text-xs text-slate-600 dark:text-slate-200">מראה את {heatmapData.length} המיקומים החמים ביותר בחודש האחרון</span>
                  {isFetchingHeatmap && <div className="text-[10px] text-amber-400 mt-1 animate-pulse">מעדכן נתונים...</div>}
                </div>
              </div>
            </div>
          </React.Suspense>
        )}
      </div>

      {isDailyReportModalOpen && (
        <ConfirmationModal
          isOpen={isDailyReportModalOpen}
          onClose={() => setIsDailyReportModalOpen(false)}
          onConfirm={confirmDailyReport}
          title="הפקת דוח הכנסות יומי"
          message="האם להפיק עכשיו דוח הכנסות יומי? הפעולה עשויה לקחת מספר שניות."
          type="info"
          confirmText="הפק דוח"
          cancelText="ביטול"
          isLoading={isDailyReportLoading}
        />
      )}

      {selectedOrderId && (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center z-[100] p-2 sm:p-4">
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl h-[92dvh] sm:h-[85vh] relative text-right" dir="rtl">
            <React.Suspense fallback={<div className="h-full flex items-center justify-center">טוען...</div>}>
              <OrderDetailsModal
                orderId={selectedOrderId}
                onClose={() => setSelectedOrderId(null)}
                onUpdate={() => fetchData(false)}
                googleMapsApiKey={settings.googleMapsApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || settings['GOOGLE_MAPS_API_KEY']}
              />
            </React.Suspense>
          </div>
        </div>
      )}

      {isCreateOrderModalOpen && (
        <React.Suspense fallback={<div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center"><Plus className="animate-spin text-white" /></div>}>
          <CreateOrderModal
            onClose={() => setIsCreateOrderModalOpen(false)}
            googleMapsApiKey={settings.googleMapsApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || settings['GOOGLE_MAPS_API_KEY']}
            onSuccess={() => {
              // [FIX ORDER-HANG] Close modal first, then defer the heavy getDashboardBundle
              // refresh by 3s. This prevents a GAS overload scenario where the frontend
              // fires a heavy getDashboardBundle immediately after createOrder completes,
              // causing a 45s timeout that looks like the order creation failed.
              // Firebase real-time listener updates the orders list in the meantime.
              setIsCreateOrderModalOpen(false);
              setTimeout(() => fetchData(false), 3000);
            }}
          />
        </React.Suspense>
      )}

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
          duration={8000}
        />
      )}

      {/* AI Briefing Modal */}
      <AnimatePresence>
        {aiBriefing && (
          <div className="fixed inset-0 z-[9999] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4">
             <motion.div 
               initial={{ opacity: 0, scale: 0.95 }}
               animate={{ opacity: 1, scale: 1 }}
               exit={{ opacity: 0, scale: 0.95 }}
               className="admin-card border border-indigo-500/10 max-w-xl w-full relative max-h-[90vh] overflow-y-auto"
               dir="rtl"
             >
                <div className="absolute top-4 left-4 p-2 bg-white/5 rounded-full cursor-pointer hover:bg-white/10" onClick={() => setAiBriefing(null)}>
                   <XCircle size={24} className="text-slate-400" />
                </div>
                <h2 className="text-2xl font-black mb-6 flex items-center gap-3">
                   <Sparkles className="text-indigo-400" size={28} />
                   סיכום מנהלים AI
                </h2>
                <div className="text-slate-300 leading-relaxed whitespace-pre-wrap font-medium">
                   {aiBriefing}
                </div>
                <button onClick={() => setAiBriefing(null)} className="admin-button-secondary w-full mt-8">סגור</button>
             </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  </div>
  );
};

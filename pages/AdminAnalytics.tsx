import React, { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
    PieChart, Pie, Cell, Legend
} from 'recharts';
import { Download, TrendingUp, BarChart3, PieChart as PieChartIcon, Zap, Users, ArrowUpRight, DollarSign, Calendar, RefreshCw, Calculator } from 'lucide-react';
import { Order } from '../types';
import { BusinessHealthReport, getBusinessHealthReport, getRevenueStats, getDemandHeatmap, getDriverLeaderboard, generateCommissionReport } from '../services/adminApi';
import { motion } from 'framer-motion';

const COLORS = ['#d8f044', '#47d9d0', '#f6bd60', '#ff7185', '#82aaff'];
const EXPENSE_CATEGORIES = [
    { key: 'infrastructure', label: 'תשתיות ואירוח' },
    { key: 'marketing', label: 'שיווק' },
    { key: 'payroll', label: 'שכר וכוח אדם' },
    { key: 'communications', label: 'תקשורת ושירותים' },
    { key: 'other', label: 'הוצאות אחרות' },
] as const;
type ExpenseCategory = typeof EXPENSE_CATEGORIES[number]['key'];
type MonthlyExpenseInputs = Record<ExpenseCategory, string>;

const emptyExpenseInputs = (): MonthlyExpenseInputs => ({
    infrastructure: '',
    marketing: '',
    payroll: '',
    communications: '',
    other: '',
});

const formatShekels = (amount: number | null) =>
    amount === null ? 'לא זמין' : `₪${amount.toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;

const formatPercent = (amount: number | null) =>
    amount === null ? 'לא זמין' : `${amount.toLocaleString('he-IL', { maximumFractionDigits: 1 })}%`;

export const AdminAnalytics = () => {
    const historicalOrders: Order[] = useSelector((state: any) => state.orders.historicalOrders || []);

    const [period, setPeriod] = useState<'week' | 'month'>('week');
    const [revenueData, setRevenueData] = useState<any>(null);
    const [demandData, setDemandData] = useState<any[]>([]);
    const [leaderboard, setLeaderboard] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDownloading, setIsDownloading] = useState(false);
    const [fetchError, setFetchError] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);
    const [financialMonth, setFinancialMonth] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });
    const [businessReport, setBusinessReport] = useState<BusinessHealthReport | null>(null);
    const [expenseInputs, setExpenseInputs] = useState<MonthlyExpenseInputs>(emptyExpenseInputs);
    const [businessReportLoading, setBusinessReportLoading] = useState(true);
    const [businessReportSaving, setBusinessReportSaving] = useState(false);
    const [businessReportError, setBusinessReportError] = useState('');
    const [businessReportNotice, setBusinessReportNotice] = useState('');

    useEffect(() => {
        let isCurrent = true;
        setBusinessReportLoading(true);
        setBusinessReport(null);
        setExpenseInputs(emptyExpenseInputs());
        setBusinessReportError('');
        setBusinessReportNotice('');

        getBusinessHealthReport({ month: financialMonth })
            .then(response => {
                if (!response.ok || !response.data) {
                    throw new Error(response.error || 'טעינת הדוח העסקי נכשלה.');
                }
                if (!isCurrent) return;
                setBusinessReport(response.data);
                setExpenseInputs(response.data.expenses.recorded
                    ? {
                        infrastructure: String(response.data.expenses.categories.infrastructure),
                        marketing: String(response.data.expenses.categories.marketing),
                        payroll: String(response.data.expenses.categories.payroll),
                        communications: String(response.data.expenses.categories.communications),
                        other: String(response.data.expenses.categories.other),
                    }
                    : emptyExpenseInputs());
            })
            .catch(error => {
                if (isCurrent) {
                    setBusinessReportError(error instanceof Error ? error.message : 'טעינת הדוח העסקי נכשלה.');
                }
            })
            .finally(() => {
                if (isCurrent) setBusinessReportLoading(false);
            });

        return () => { isCurrent = false; };
    }, [financialMonth]);

    const handleCalculateBusinessReport = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const missingCategory = EXPENSE_CATEGORIES.find(({ key }) => {
            const value = expenseInputs[key].trim();
            return !value || !Number.isFinite(Number(value)) || Number(value) < 0;
        });
        if (missingCategory) {
            setBusinessReportError(`יש להזין הוצאה תקינה ולא שלילית בקטגוריה: ${missingCategory.label}.`);
            return;
        }

        setBusinessReportSaving(true);
        setBusinessReportError('');
        setBusinessReportNotice('');
        try {
            const expenses: Record<ExpenseCategory, number> = {
                infrastructure: Number(expenseInputs.infrastructure),
                marketing: Number(expenseInputs.marketing),
                payroll: Number(expenseInputs.payroll),
                communications: Number(expenseInputs.communications),
                other: Number(expenseInputs.other),
            };
            const response = await getBusinessHealthReport({ month: financialMonth, expenses });
            if (!response.ok || !response.data) {
                throw new Error(response.error || 'שמירת ההוצאות וחישוב הדוח נכשלו.');
            }
            setBusinessReport(response.data);
            setBusinessReportNotice('ההוצאות נשמרו והדוח חושב מחדש.');
        } catch (error) {
            setBusinessReportError(error instanceof Error ? error.message : 'שמירת ההוצאות וחישוב הדוח נכשלו.');
        } finally {
            setBusinessReportSaving(false);
        }
    };

    useEffect(() => {
        const fetchAllStats = async () => {
            setLoading(true);
            try {
                const [revRes, demandRes, leaderRes] = await Promise.all([
                    getRevenueStats(period),
                    getDemandHeatmap(),
                    getDriverLeaderboard()
                ]);

                if (revRes.ok) setRevenueData(revRes.data);
                if (demandRes.ok) setDemandData(demandRes.data);
                if (leaderRes.ok) setLeaderboard(leaderRes.data);
                const failures = [
                    !revRes.ok && (revRes.error || 'נתוני הכנסות'),
                    !demandRes.ok && (demandRes.error || 'נתוני ביקוש'),
                    !leaderRes.ok && (leaderRes.error || 'דירוג נהגים')
                ].filter(Boolean);
                setFetchError(failures.length ? `חלק מנתוני האנליטיקה לא נטענו: ${failures.join(', ')}` : '');
            } catch (error) {
                const message = error instanceof Error ? error.message : 'שגיאת תקשורת לא צפויה';
                setFetchError(`טעינת נתוני האנליטיקה נכשלה: ${message}`);
            } finally {
                setLoading(false);
            }
        };

        fetchAllStats();
    }, [period, refreshKey]);

    const handleDownloadReport = async () => {
        setIsDownloading(true);
        try {
            const endDate = new Date();
            const startDate = new Date();
            if (period === 'week') startDate.setDate(endDate.getDate() - 7);
            else startDate.setMonth(endDate.getMonth() - 1);

            const res = await generateCommissionReport({
                driverId: 'all',
                startDate: startDate.toISOString(),
                endDate: endDate.toISOString()
            });

            if (res.ok && res.data) {
                const data = res.data;
                const headers = ['ID', 'תאריך', 'נהג', 'מחיר', 'עמלה'];
                const rows = data.items.map((i: any) => [
                    i.id,
                    i.date,
                    i.driver,
                    i.price,
                    i.commission
                ]);

                let csv = '\uFEFF'; 
                csv += headers.join(',') + '\n';
                rows.forEach((r: any) => csv += r.join(',') + '\n');

                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', `TaxiWork_Report_${period}_${new Date().toISOString().split('T')[0]}.csv`);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            }
        } catch (error) {
            console.error("Download failed", error);
        } finally {
            setIsDownloading(false);
        }
    };

    const processPieData = () => {
        let completed = 0, cancelled = 0;
        historicalOrders.forEach(o => {
            if (o.status === 'completed') completed++;
            else if (o.status === 'cancelled') cancelled++;
        });

        const total = completed + cancelled || 1;
        return [
            { name: 'הושלמו', value: completed, color: '#d8f044', percent: Math.round((completed/total)*100) },
            { name: 'בוטלו', value: cancelled, color: '#ff7185', percent: Math.round((cancelled/total)*100) }
        ];
    };

    const pieData = processPieData();
    const barData = revenueData?.chartData || [];

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            return (
                <div className="admin-card border-slate-200 p-4 rounded-2xl shadow-2xl">
                    <p className="text-slate-500 text-xs font-black mb-2 uppercase tracking-tighter">{label}</p>
                    {payload.map((entry: any, index: number) => (
                        <div key={index} className="flex items-center gap-3 mb-1">
                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }}></div>
                            <span className="text-slate-900 font-bold text-sm">{entry.name}:</span>
                            <span className="text-slate-900 font-black text-sm">₪{entry.value.toLocaleString()}</span>
                        </div>
                    ))}
                </div>
            );
        }
        return null;
    };

    return (
        <div className="space-y-10 pb-20" dir="rtl">
            {/* Action Bar */}
            <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 admin-card relative overflow-hidden"
            >
                <div className="relative z-10">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-indigo-500/20 rounded-lg">
                            <BarChart3 className="text-indigo-400" size={24} />
                        </div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tight">אנליטיקה עסקית</h2>
                    </div>
                    <p className="text-slate-400 font-medium">סקירה מקיפה של ביצועי התחנה ורווחיות נהגים</p>
                </div>

                <div className="flex flex-wrap gap-4 w-full lg:w-auto relative z-10">
                    <div className="bg-slate-100/80 p-1.5 rounded-2xl flex items-center border border-slate-200 backdrop-blur-md dark:bg-slate-800/60 dark:border-slate-700" role="group" aria-label="תקופת נתוני האנליטיקה">
                        <button
                            type="button"
                            onClick={() => setPeriod('week')}
                            aria-pressed={period === 'week'}
                            className={`tab-pill ${period === 'week' ? 'tab-pill-active' : ''}`}
                        >
                            שבועי
                        </button>
                        <button
                            type="button"
                            onClick={() => setPeriod('month')}
                            aria-pressed={period === 'month'}
                            className={`tab-pill ${period === 'month' ? 'tab-pill-active' : ''}`}
                        >
                            חודשי
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={handleDownloadReport}
                        disabled={isDownloading}
                        className="admin-button-secondary min-h-11 flex items-center gap-3 disabled:opacity-50"
                    >
                        {isDownloading ? <Zap className="animate-spin" size={18} /> : <Download size={18} />}
                        ייצוא נתונים
                    </button>
                </div>
                
                {/* Decorative background glow */}
                <div className="absolute -top-24 -right-24 w-64 h-64 bg-indigo-500/10 blur-[100px] pointer-events-none"></div>
            </motion.div>

            {fetchError && (
                <div role="alert" className="flex flex-col gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-semibold">{fetchError}</p>
                    <button type="button" onClick={() => setRefreshKey(value => value + 1)} disabled={loading} className="admin-button-secondary inline-flex min-h-11 items-center justify-center gap-2 px-4 disabled:opacity-60">
                        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> נסה שוב
                    </button>
                </div>
            )}

            <section className="admin-card space-y-6" aria-labelledby="business-health-title">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <div className="flex items-center gap-3">
                            <Calculator className="text-emerald-500" size={24} />
                            <h3 id="business-health-title" className="text-2xl font-black text-slate-900">דוח כדאיות עסקי חודשי</h3>
                        </div>
                        <p className="mt-2 text-sm text-slate-500">
                            החישוב מבוסס על נסיעות שהושלמו ושולמו ועל העמלות שנרשמו בפועל.
                            שיעור הביטולים מחושב מכלל ההזמנות שנוצרו בחודש; לקוח חוזר ביצע לפחות שתי נסיעות כאלה באותו חודש.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleCalculateBusinessReport} className="space-y-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="space-y-2 text-sm font-bold text-slate-700">
                            חודש הדוח
                            <input
                                type="month"
                                value={financialMonth}
                                onChange={event => setFinancialMonth(event.target.value)}
                                required
                                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                            />
                        </label>
                        {EXPENSE_CATEGORIES.map(({ key, label }) => (
                            <label key={key} className="space-y-2 text-sm font-bold text-slate-700">
                                הוצאות — {label} (₪)
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={expenseInputs[key]}
                                    onChange={event => setExpenseInputs(current => ({ ...current, [key]: event.target.value }))}
                                    required
                                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                />
                            </label>
                        ))}
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-slate-500">יש להזין את הוצאות החודש בפועל בכל הקטגוריות. ערך 0 פירושו שלא הייתה הוצאה בקטגוריה.</p>
                        <button
                            type="submit"
                            disabled={businessReportSaving || businessReportLoading}
                            className="admin-button-primary admin-primary-button inline-flex min-h-11 items-center justify-center gap-2 disabled:opacity-60"
                        >
                            <Calculator size={18} className={businessReportSaving ? 'animate-pulse' : ''} />
                            {businessReportSaving ? 'שומר ומחשב…' : 'שמור הוצאות וחשב דוח'}
                        </button>
                    </div>
                </form>

                {businessReportError && (
                    <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm font-semibold text-rose-900">
                        {businessReportError}
                    </div>
                )}
                {businessReportNotice && (
                    <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
                        {businessReportNotice}
                    </div>
                )}
                {businessReportLoading && (
                    <p role="status" className="text-sm font-bold text-slate-500">טוען נתונים ומחשב את תמונת המצב…</p>
                )}

                {businessReport && !businessReportLoading && (
                    <>
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                            {[
                                { label: 'הזמנות שנוצרו', value: businessReport.orderCount.toLocaleString('he-IL') },
                                { label: 'נסיעות שהושלמו ושולמו', value: businessReport.completedPaidRideCount.toLocaleString('he-IL') },
                                { label: 'מחזור נסיעות', value: formatShekels(businessReport.grossFareRevenue) },
                                { label: 'עמלת תחנה בפועל', value: formatShekels(businessReport.actualStationCommission) },
                                { label: 'הוצאות חודשיות', value: businessReport.expenses.recorded ? formatShekels(businessReport.expenses.total) : 'טרם הוזנו' },
                                { label: 'יתרה לאחר הוצאות מדווחות', value: businessReport.expenses.recorded ? formatShekels(businessReport.netContribution) : 'טרם חושבה' },
                                { label: 'יתרה לנסיעה ששולמה', value: businessReport.expenses.recorded ? formatShekels(businessReport.contributionPerPaidRide) : 'טרם חושבה' },
                                { label: 'שיעור ביטולים', value: formatPercent(businessReport.cancellationRate) },
                                { label: 'שיעור לקוחות חוזרים', value: businessReport.repeatCustomerRate === null
                                    ? 'לא זמין'
                                    : `${formatPercent(businessReport.repeatCustomerRate)} (${businessReport.repeatCustomers}/${businessReport.identifiableCustomers})` },
                                { label: 'ביטולים בחודש', value: businessReport.cancelledCount.toLocaleString('he-IL') },
                            ].map(metric => (
                                <div key={metric.label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                    <p className="text-xs font-bold text-slate-500">{metric.label}</p>
                                    <p className="mt-2 text-lg font-black text-slate-900">{metric.value}</p>
                                </div>
                            ))}
                        </div>
                        <p className="text-xs text-slate-500">
                            היתרה מחושבת כעמלות שנרשמו בפועל פחות ההוצאות המדווחות; היא אינה תחליף לדוח חשבונאי. היתרה לנסיעה מחלקת את הסכום במספר הנסיעות שהושלמו ושולמו.
                        </p>

                        {businessReport.expenses.recorded && (
                            <div className="rounded-2xl border border-slate-200 p-4">
                                <h4 className="mb-3 font-black text-slate-900">פירוט הוצאות לחודש {businessReport.month}</h4>
                                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {EXPENSE_CATEGORIES.map(({ key, label }) => (
                                        <div key={key} className="flex justify-between gap-3 text-sm">
                                            <dt className="text-slate-500">{label}</dt>
                                            <dd className="font-bold text-slate-900">{formatShekels(businessReport.expenses.categories[key])}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        )}

                        {(businessReport.completedUnpaidCount > 0 || !businessReport.commissionDataComplete || !businessReport.expenses.recorded) && (
                            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                                <p className="font-black">הערות לאיכות הנתונים</p>
                                {!businessReport.expenses.recorded && <p className="mt-1">הוצאות החודש עדיין לא דווחו; היתרה לאחר הוצאות אינה מחושבת.</p>}
                                {businessReport.completedUnpaidCount > 0 && <p className="mt-1">{businessReport.completedUnpaidCount} נסיעות שהושלמו אך אינן מסומנות כשולמו לא נכללו במדדי ההכנסה והעמלה.</p>}
                                {!businessReport.commissionDataComplete && <p className="mt-1">{businessReport.missingCommissionCount} נסיעות שהושלמו ושולמו חסרות סכום עמלה; היתרה אינה מוצגת כדי למנוע מסקנה מטעה.</p>}
                            </div>
                        )}
                    </>
                )}
            </section>

            {/* Core Metrics Grid */}
            <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                {[
                    { label: 'מחזור עסקאות', value: `₪${revenueData?.totalRevenue?.toLocaleString() || 0}`, icon: DollarSign, color: 'from-emerald-100 to-emerald-50', iconColor: 'text-emerald-500 dark:text-emerald-300' },
                    { label: 'עמלות תחנה', value: `₪${revenueData?.totalCommission?.toLocaleString() || 0}`, icon: Zap, color: 'from-amber-500/20 to-amber-500/5', iconColor: 'text-amber-400' },
                    { label: 'נסיעות שהושלמו', value: revenueData?.rideCount || 0, icon: TrendingUp, color: 'from-indigo-500/20 to-indigo-500/5', iconColor: 'text-indigo-400' },
                    { label: 'נהגים פעילים', value: leaderboard.length, icon: Users, color: 'from-purple-500/20 to-purple-500/5', iconColor: 'text-purple-400' },
                ].map((stat, i) => (
                    <motion.div 
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.1 }}
                        key={i} 
                        className={`bg-gradient-to-br ${stat.color} p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] border border-slate-200 shadow-xl relative group overflow-hidden`}
                    >
                        <div className="flex flex-col gap-4 relative z-10">
                            <div className={`w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center ${stat.iconColor} border border-slate-200 shadow-inner`}>
                                <stat.icon size={24} />
                            </div>
                            <div>
                                <p className="text-slate-500 text-xs font-black uppercase tracking-widest mb-1">{stat.label}</p>
                                <p className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight">{stat.value}</p>
                            </div>
                        </div>
                        <ArrowUpRight className="absolute top-6 left-6 text-slate-300 group-hover:text-slate-500 transition-colors" size={24} />
                    </motion.div>
                ))}
            </div>

            {/* Primary Analysis Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Revenue Trend Chart */}
                <motion.div 
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="lg:col-span-2 admin-card relative overflow-hidden"
                >
                    <div className="flex justify-between items-center mb-10">
                        <div className="flex items-center gap-3">
                            <div className="w-1.5 h-8 bg-indigo-500 rounded-full"></div>
                            <h3 className="text-2xl font-black text-slate-900">מגמות הכנסה ועמלה</h3>
                        </div>
                        <div className="flex items-center gap-4 text-[10px] font-black text-slate-500 tracking-widest uppercase">
                            <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> הכנסה</div>
                            <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-amber-500"></div> עמלה</div>
                        </div>
                    </div>

                    <div className="h-[450px] w-full mt-4" dir="ltr">
                        {loading ? (
                            <div className="w-full h-full flex items-center justify-center"><Zap className="animate-spin text-indigo-500" /></div>
                        ) : barData.length === 0 ? (
                            <div className="w-full h-full flex flex-col items-center justify-center space-y-4 opacity-50">
                                <BarChart3 size={64} className="text-slate-600" />
                                <p className="text-slate-400 font-bold">אין נתונים זמינים לתקופה זו</p>
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={barData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                                    <defs>
                                        <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#d8f044" stopOpacity={0.3} />
                                            <stop offset="95%" stopColor="#d8f044" stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="colorComm" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#47d9d0" stopOpacity={0.3} />
                                            <stop offset="95%" stopColor="#47d9d0" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.25)" />
                                    <XAxis 
                                        dataKey="date" 
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} 
                                        dy={15}
                                    />
                                    <YAxis 
                                        yAxisId="left"
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#d8f044', fontSize: 12, fontWeight: 700 }}
                                        tickFormatter={(val) => `₪${val}`}
                                    />
                                    <YAxis 
                                        yAxisId="right"
                                        orientation="right"
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#47d9d0', fontSize: 12, fontWeight: 700 }}
                                        tickFormatter={(val) => `₪${val}`}
                                    />
                                    <RechartsTooltip content={<CustomTooltip />} />
                                    <Legend verticalAlign="top" height={36}/>
                                    <Area 
                                        yAxisId="left"
                                        type="monotone" 
                                        dataKey="revenue" 
                                        name="הכנסה ברוטו (₪)" 
                                        stroke="#d8f044"
                                        strokeWidth={4} 
                                        fillOpacity={1} 
                                        fill="url(#colorRev)" 
                                        animationDuration={1500}
                                    />
                                    <Area 
                                        yAxisId="right"
                                        type="monotone" 
                                        dataKey="commission" 
                                        name="עמלת תחנה (₪)" 
                                        stroke="#47d9d0"
                                        strokeWidth={4} 
                                        fillOpacity={1} 
                                        fill="url(#colorComm)" 
                                        animationDuration={2000}
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </motion.div>

                {/* Status Breakdown */}
                <motion.div 
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="admin-card p-8 md:p-10 rounded-[2.5rem] flex flex-col"
                >
                    <h3 className="text-2xl font-black text-slate-900 flex items-center gap-3 mb-10">
                        <PieChartIcon className="text-orange-500" size={28} />
                        יחס המרה
                    </h3>
                    
                    <div className="flex-1 min-h-[300px] w-full flex items-center justify-center relative" dir="ltr">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={80}
                                    outerRadius={110}
                                    paddingAngle={10}
                                    dataKey="value"
                                    stroke="none"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <RechartsTooltip />
                            </PieChart>
                        </ResponsiveContainer>
                        
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-4xl font-black text-slate-900">{pieData[0].percent}%</span>
                            <span className="text-[10px] text-slate-500 font-black uppercase tracking-widest">הצלחה</span>
                        </div>
                    </div>

                    <div className="space-y-4 mt-8 pt-8 border-t border-slate-200">
                        {pieData.map((d, i) => (
                            <div key={i} className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color }}></div>
                                    <span className="text-sm font-bold text-slate-700">{d.name}</span>
                                </div>
                                <span className="text-sm font-black text-slate-900">{d.value}</span>
                            </div>
                        ))}
                    </div>
                </motion.div>
            </div>

            {/* Performance Leaderboard */}
            <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="admin-card p-10 rounded-[2.5rem]"
            >
                <div className="flex justify-between items-center mb-10">
                    <h3 className="text-2xl font-black text-slate-900 flex items-center gap-3">
                        <Users className="text-indigo-500" size={28} />
                        מובילי ביצועים
                    </h3>
                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-4 py-2 bg-slate-100 rounded-xl border border-slate-200">דירוג נהגים מובילים</div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-right">
                        <thead>
                            <tr className="text-slate-500 text-[10px] font-black uppercase tracking-widest border-b border-slate-200">
                                <th className="pb-6 pr-6">נהג</th>
                                <th className="pb-6">נסיעות</th>
                                <th className="pb-6">מחזור כולל</th>
                                <th className="pb-6">דירוג לקוחות</th>
                                <th className="pb-6">סטטוס אחרון</th>
                            </tr>
                        </thead>
                        <tbody className="text-slate-900">
                            {leaderboard.slice(0, 8).map((d, i) => (
                                <tr key={i} className="border-b border-slate-200 hover:bg-slate-100 transition-all duration-300 group">
                                    <td className="py-6 pr-6">
                                        <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 font-black text-sm border border-indigo-500/20 shadow-lg group-hover:scale-110 transition-transform">
                                                {d.name.charAt(0)}
                                            </div>
                                            <span className="font-bold text-lg">{d.name}</span>
                                        </div>
                                    </td>
                                    <td className="py-6">
                                        <span className="bg-slate-100 px-4 py-1.5 rounded-xl text-indigo-500 font-black border border-slate-200 shadow-inner">{d.rides}</span>
                                    </td>
                                    <td className="py-6 font-black text-xl tracking-tight">₪{d.revenue.toLocaleString()}</td>
                                    <td className="py-6">
                                        <div className="flex items-center gap-1.5 bg-amber-500/10 w-fit px-4 py-1.5 rounded-xl border border-amber-500/20">
                                            <span className="text-amber-500 font-black">{d.rating}</span>
                                            <span className="text-amber-500/50">★</span>
                                        </div>
                                    </td>
                                    <td className="py-6">
                                        <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
                                            <Calendar size={14} className="opacity-50" />
                                            {d.lastActive}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </motion.div>
        </div>
    );
};

export default AdminAnalytics;

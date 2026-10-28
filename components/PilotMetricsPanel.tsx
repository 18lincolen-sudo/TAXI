import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Clock3, Database, RefreshCw, Server, Wifi, XCircle } from 'lucide-react';
import { getPilotMetrics } from '../services/adminApi';

type PilotDay = {
  date: string;
  samples: number;
  bridgeAvailable: number;
  bridgeMeasured: number;
  bridgeResponseMs: number;
  bridgeResponseCount: number;
  sheetsAvailable: number;
  sheetsMeasured: number;
  sheetsResponseMs: number;
  sheetsResponseCount: number;
  firebaseAvailable: number;
  firebaseMeasured: number;
  queueMax: number;
  notificationFailures: number;
};

type PilotMetrics = {
  retentionDays: number;
  collectedAt: string;
  summary: {
    samples: number;
    gasHeartbeatCoveragePercent: number | null;
    bridgeAvailabilityPercent: number | null;
    bridgeAverageResponseMs: number | null;
    sheetsAvailabilityPercent: number | null;
    sheetsAverageResponseMs: number | null;
    firebaseAvailabilityPercent: number | null;
    firebaseAverageResponseMs: number | null;
    peakQueue: number;
    notificationFailures: number;
    terminalNotificationFailures: number;
  };
  days: PilotDay[];
};

const percentage = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;
const milliseconds = (value: number | null) => value === null ? '—' : `${value} ms`;
const formatDate = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });

export const PilotMetricsPanel: React.FC = () => {
  const [metrics, setMetrics] = useState<PilotMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getPilotMetrics();
      if (!result.ok || !result.data) {
        setError(result.error || 'לא ניתן לטעון את מדדי הפיילוט');
        return;
      }
      setMetrics(result.data);
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? `טעינת מדדי הפיילוט נכשלה: ${requestError.message}` : 'טעינת מדדי הפיילוט נכשלה.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const summary = metrics?.summary;
  const cards = [
    { label: 'רציפות heartbeat GAS', value: percentage(summary?.gasHeartbeatCoveragePercent ?? null), detail: `${summary?.samples ?? 0} דגימות מתועדות`, icon: Server, color: 'text-violet-700 bg-violet-50' },
    { label: 'זמינות Bridge', value: percentage(summary?.bridgeAvailabilityPercent ?? null), detail: `זמן תגובה ממוצע ${milliseconds(summary?.bridgeAverageResponseMs ?? null)}`, icon: Wifi, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'זמינות Google Sheets', value: percentage(summary?.sheetsAvailabilityPercent ?? null), detail: `זמן תגובה ממוצע ${milliseconds(summary?.sheetsAverageResponseMs ?? null)}`, icon: Database, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'זמינות Firebase', value: percentage(summary?.firebaseAvailabilityPercent ?? null), detail: `זמן תגובה ממוצע ${milliseconds(summary?.firebaseAverageResponseMs ?? null)}`, icon: Database, color: 'text-blue-700 bg-blue-50' },
    { label: 'שיא פריטים בתור', value: String(summary?.peakQueue ?? '—'), detail: `${summary?.samples ?? 0} דגימות בתקופה`, icon: Activity, color: 'text-amber-700 bg-amber-50' },
    { label: 'כשלי התראות שנרשמו', value: String(summary?.notificationFailures ?? '—'), detail: `${summary?.terminalNotificationFailures ?? 0} כשלונות סופיים; שמירה ל־${metrics?.retentionDays ?? 30} יום`, icon: XCircle, color: 'text-rose-700 bg-rose-50' }
  ];

  return (
    <section className="dashboard-panel p-5 sm:p-6 space-y-5" aria-labelledby="pilot-metrics-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="pilot-metrics-title" className="text-xl font-black text-slate-900">מדדי פיילוט — 30 יום</h2>
          <p className="mt-1 text-sm text-slate-600">דגימה תקופתית של זמינות, זמני תגובה, תורים וכשלי התראות.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="admin-button-secondary inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> רענן
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {cards.map(({ label, value, detail, icon: Icon, color }) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-xs font-bold text-slate-600">{label}</p><p className="mt-2 text-2xl font-black text-slate-900">{value}</p></div>
              <span className={`rounded-xl p-2 ${color}`}><Icon size={18} /></span>
            </div>
            <p className="mt-2 text-xs font-medium text-slate-600">{detail}</p>
          </div>
        ))}
      </div>

      {!loading && metrics?.days.every(day => day.samples === 0) && !error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          עדיין אין דגימות היסטוריות. הנתונים יתחילו להצטבר לאחר הפעלת טריגר ניטור GAS.
        </div>
      )}

      {metrics && metrics.days.some(day => day.samples > 0) && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[760px] text-right text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr><th className="p-3">תאריך</th><th className="p-3">דגימות</th><th className="p-3">Bridge זמין</th><th className="p-3">זמן תגובת Bridge</th><th className="p-3">Sheets זמין</th><th className="p-3">זמן תגובת Sheets</th><th className="p-3">שיא תור</th><th className="p-3">כשלי התראות</th></tr>
            </thead>
            <tbody>
              {metrics.days.filter(day => day.samples > 0).slice().reverse().map(day => (
                <tr key={day.date} className="border-t border-slate-100">
                  <td className="p-3 font-bold text-slate-900">{formatDate(day.date)}</td>
                  <td className="p-3">{day.samples}</td>
                  <td className="p-3">{percentage(day.bridgeMeasured ? Math.round((day.bridgeAvailable / day.bridgeMeasured) * 1000) / 10 : null)}</td>
                  <td className="p-3">{milliseconds(day.bridgeResponseCount ? Math.round(day.bridgeResponseMs / day.bridgeResponseCount) : null)}</td>
                  <td className="p-3">{percentage(day.sheetsMeasured ? Math.round((day.sheetsAvailable / day.sheetsMeasured) * 1000) / 10 : null)}</td>
                  <td className="p-3">{milliseconds(day.sheetsResponseCount ? Math.round(day.sheetsResponseMs / day.sheetsResponseCount) : null)}</td>
                  <td className="p-3">{day.queueMax}</td>
                  <td className="p-3">{day.notificationFailures}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <Clock3 size={14} /> {metrics?.collectedAt ? `עודכן ${new Date(metrics.collectedAt).toLocaleString('he-IL')}` : 'ממתין למדדים ראשונים'}
      </p>
      <p className="text-xs text-slate-600">אחוזי שירות מחושבים מהדגימות שנשמרו; רציפות heartbeat משקפת גם פערים באיסוף.</p>
    </section>
  );
};

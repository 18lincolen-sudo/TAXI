import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Boxes,
  Check,
  ChevronDown,
  HelpCircle,
  Cloud,
  Database,
  FileText,
  Globe,
  Loader2,
  LogOut,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  ShieldX,
  Terminal,
  Wifi,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { masterApi, type AuditEntry, type ContentEntry, type IntegrationCheck, type Overview } from './api';
import { firebaseAuth, googleProvider, isFirebaseConfigured } from './firebase';
import { PUBLIC_CONTENT_KEYS } from '../shared/contentRegistry.js';

type ViewKey = 'overview' | 'content' | 'deployments' | 'diagnostics' | 'audit';
type SiteKey = 'passenger' | 'driver' | 'admin';
type Notice = { kind: 'success' | 'error'; text: string };

const siteLabels: Record<SiteKey, string> = {
  passenger: 'אתר הנוסעים',
  driver: 'אתר הנהגים',
  admin: 'מערכת הניהול'
};
const siteKeys: SiteKey[] = ['passenger', 'driver', 'admin'];

const navigation: Array<{ key: ViewKey; label: string; icon: typeof Activity }> = [
  { key: 'overview', label: 'סקירה מערכתית', icon: Activity },
  { key: 'content', label: 'מרכז תוכן', icon: FileText },
  { key: 'deployments', label: 'פריסות', icon: Rocket },
  { key: 'diagnostics', label: 'איתור תקלות', icon: Terminal },
  { key: 'audit', label: 'יומן ביקורת', icon: ShieldCheck }
];

const statusLabels: Record<string, string> = {
  healthy: 'תקין',
  error: 'שגיאה',
  unreachable: 'לא זמין',
  not_configured: 'לא הוגדר',
  unknown: 'לא ידוע'
};

function StatusBadge({ status }: { status: string }) {
  const positive = status === 'healthy';
  const unavailable = status === 'not_configured';
  return (
    <span className={`status-badge ${positive ? 'is-healthy' : unavailable ? 'is-muted' : 'is-error'}`}>
      <span className="status-dot" />
      {statusLabels[status] || status}
    </span>
  );
}

function NoticeBanner({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return (
    <div className={`notice-banner ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
      {notice.kind === 'error' ? <AlertTriangle size={18} /> : <Check size={18} />}
      <span>{notice.text}</span>
      <button onClick={onDismiss} aria-label="סגירת הודעה"><X size={16} /></button>
    </div>
  );
}

export function MasterApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [view, setView] = useState<ViewKey>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    document.documentElement.lang = 'he';
    document.documentElement.dir = 'rtl';
    if (!firebaseAuth) {
      setAuthReady(true);
      return;
    }
    return onAuthStateChanged(firebaseAuth, nextUser => {
      setUser(nextUser);
      setAuthorized(false);
      setAuthReady(true);
    });
  }, []);

  const loadOverview = useCallback(async (activeUser: User, quiet = false) => {
    setRefreshing(true);
    try {
      const configuredApiUrl = (import.meta.env.VITE_MASTER_API_URL || '/api').replace(/\/+$/, '');
      const apiBase = configuredApiUrl.endsWith('/api') ? configuredApiUrl : `${configuredApiUrl}/api`;
      const [identity, data] = await Promise.all([
        fetch(`${apiBase}/v1/me`, {
          headers: { authorization: `Bearer ${await activeUser.getIdToken()}` }
        }).then(async response => {
          if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw new Error(body?.error || `Authentication check failed (${response.status}).`);
          }
          return response.json();
        }),
        masterApi.getOverview(activeUser)
      ]);
      if (!identity.uid) throw new Error('The server did not return an authenticated MASTER identity.');
      setAuthorized(true);
      setOverview(data);
    } catch (error) {
      setAuthorized(false);
      setOverview(null);
      if (!quiet) setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'לא ניתן לטעון נתוני מערכת.' });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (user) void loadOverview(user, true);
  }, [user, loadOverview]);

  const handleLogin = async () => {
    if (!firebaseAuth) return;
    setLoading(true);
    try {
      await signInWithPopup(firebaseAuth, googleProvider);
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'ההתחברות נכשלה.' });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!firebaseAuth) return;
    await signOut(firebaseAuth);
    setOverview(null);
    setAuthorized(false);
  };

  if (!authReady) return <LoadingScreen />;
  if (!isFirebaseConfigured) return <ConfigurationScreen />;
  if (!user || !authorized) {
    if (user && !authorized && !refreshing) {
      return (
        <LoginScreen
          busy={loading || refreshing}
          error={notice?.text || 'החשבון אומת ב־Firebase אך אינו מורשה ב־MASTER. בקש ממנהל מערכת להוסיף את UID שלך ל־MASTER_ADMIN_UIDS.'}
          onLogin={handleLogin}
          onRetry={() => void loadOverview(user)}
        />
      );
    }
    if (!user) return <LoginScreen busy={loading} error={notice?.kind === 'error' ? notice.text : ''} onLogin={handleLogin} />;
    return <LoadingScreen />;
  }

  const refresh = () => void loadOverview(user);
  return (
    <div className="master-app">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-emblem"><Boxes size={22} /></div>
          <div><strong>MASTER</strong><span>CONTROL PLANE</span></div>
        </div>

        <div className="workspace-label">מרחבי מערכת</div>
        <div className="workspace-list">
          {siteKeys.map((site, index) => (
            <div className="workspace-item" key={site}>
              <span className={`workspace-icon icon-${site}`}><Globe size={16} /></span>
              <span>{siteLabels[site]}</span>
              <span className="workspace-code">0{index + 1}</span>
            </div>
          ))}
          <div className="workspace-item">
            <span className="workspace-icon icon-bridge"><Bot size={16} /></span>
            <span>WhatsApp Bridge</span>
            <span className="workspace-code">API</span>
          </div>
        </div>

        <div className="workspace-label nav-label">מרכז שליטה</div>
        <nav className="side-nav" aria-label="ניווט MASTER">
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>
              <Icon size={18} /><span>{label}</span>{view === key && <span className="nav-active-mark" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="security-note">
            <ShieldCheck size={17} />
            <span><strong>גישה מוגנת</strong><small>Firebase Auth · allowlist</small></span>
          </div>
          <button className="profile-button" onClick={handleLogout}>
            <div className="avatar">{(user.displayName || user.email || 'M').slice(0, 1).toUpperCase()}</div>
            <span className="profile-details"><strong>{user.displayName || 'מנהל מערכת'}</strong><small>{user.email}</small></span>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>TAXIPRO</span><span className="crumb-divider">/</span><strong>{navigation.find(item => item.key === view)?.label}</strong></div>
          <div className="topbar-actions">
            <div className="system-status"><span className="live-pulse" /> סביבת מערכת</div>
            <button className="icon-button" onClick={refresh} disabled={refreshing} aria-label="רענון מצב המערכת">
              <RefreshCw size={17} className={refreshing ? 'spinning' : ''} />
            </button>
            <div className="profile-mini">{user.displayName || user.email}</div>
          </div>
        </header>

        <div className="page-content">
          {notice && <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />}
          {view === 'overview' && <OverviewPage overview={overview} refreshing={refreshing} onRefresh={refresh} />}
          {view === 'content' && <ContentPage user={user} onNotice={setNotice} />}
          {view === 'deployments' && <DeploymentsPage user={user} onNotice={setNotice} />}
          {view === 'diagnostics' && <DiagnosticsPage user={user} onNotice={setNotice} />}
          {view === 'audit' && <AuditPage entries={overview?.recentAudit || []} />}
        </div>
        <footer className="page-footer"><span>MASTER · מערכת שליטה מופרדת</span><span>גישה לפי הרשאות שרת</span></footer>
      </main>
    </div>
  );
}

function LoadingScreen() {
  return <div className="center-screen"><Loader2 className="spinning" size={30} /><span>מאמת חיבור למערכת...</span></div>;
}

function ConfigurationScreen() {
  return (
    <div className="center-screen configuration-screen">
      <div className="login-card">
        <div className="brand-emblem large"><Boxes size={25} /></div>
        <p className="eyebrow">MASTER · הגדרה ראשונית</p>
        <h1>נדרש להגדיר Firebase Auth</h1>
        <p>הגדר ב־Netlify את ערכי Firebase הציבוריים שמופיעים ב־<code>MASTER/.env.example</code>. ללא Firebase Auth, הכניסה למרכז השליטה נשארת חסומה.</p>
      </div>
    </div>
  );
}

function LoginScreen({ busy, error, onLogin, onRetry }: { busy: boolean; error: string; onLogin: () => void; onRetry?: () => void }) {
  return (
    <div className="center-screen login-screen">
      <div className="login-card">
        <div className="brand-emblem large"><Boxes size={25} /></div>
        <p className="eyebrow">TAXIPRO · SYSTEM CONTROL</p>
        <h1>מרכז השליטה הראשי</h1>
        <p>גישה מאובטחת לניהול האתרים, התוכן, האינטגרציות והפריסות.</p>
        {error && <div className="login-error"><ShieldX size={17} /><span>{error}</span></div>}
        <button className="primary-button login-button" onClick={onLogin} disabled={busy}>
          {busy ? <Loader2 size={18} className="spinning" /> : <ShieldCheck size={18} />}
          התחברות מאובטחת עם Google
          <ArrowUpRight size={17} />
        </button>
        {onRetry && <button className="quiet-button" onClick={onRetry} disabled={busy}>בדיקה מחדש</button>}
        <small className="login-footnote"><ShieldCheck size={14} /> כל פעולה נבדקת גם בצד השרת</small>
      </div>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="heading-description">{description}</p></div>
      {action}
    </div>
  );
}

function OverviewPage({ overview, refreshing, onRefresh }: { overview: Overview | null; refreshing: boolean; onRefresh: () => void }) {
  const checks = overview?.integrations || [];
  const healthyCount = checks.filter(check => check.status === 'healthy').length;
  const errors = checks.filter(check => check.status === 'error' || check.status === 'unreachable').length;
  return (
    <>
      <PageHeading eyebrow="MASTER / OVERVIEW" title="תמונת מצב מערכתית" description="תצוגה מרוכזת של האתרים, השירותים והאינטגרציות המחוברות." action={
        <button className="secondary-button" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} className={refreshing ? 'spinning' : ''} /> רענון נתונים</button>
      } />
      <section className="welcome-strip">
        <div><span className="welcome-tag"><Activity size={14} /> SYSTEM PULSE</span><h2>כל מערכות החברה במקום אחד</h2><p>מצב שירותים, עריכת תוכן, פריסות ותיעוד פעולות מנהלים.</p></div>
        <div className="welcome-art"><div className="art-ring ring-one" /><div className="art-ring ring-two" /><Boxes size={48} /></div>
        <div className="welcome-metrics"><span><strong>{healthyCount}</strong><small>שירותים תקינים</small></span><i /><span><strong>{errors}</strong><small>דורשים בדיקה</small></span></div>
      </section>
      <div className="summary-grid">
        <SummaryCard icon={Globe} label="אתרי מערכת" value="03" detail="נוסעים · נהגים · ניהול" tone="blue" />
        <SummaryCard icon={Cloud} label="ספקי תשתית" value="04" detail="Firebase · GAS · Netlify · Render" tone="violet" />
        <SummaryCard icon={Activity} label="בדיקות תקינות" value={`${healthyCount.toString().padStart(2, '0')}/${checks.length.toString().padStart(2, '0')}`} detail={errors ? `${errors} בדיקות דורשות טיפול` : 'נבדק מול השירותים שהוגדרו'} tone="green" />
        <SummaryCard icon={ShieldCheck} label="בקרת גישה" value="ACTIVE" detail="Firebase Auth + UID allowlist" tone="amber" />
      </div>
      <div className="content-grid">
        <section className="panel">
          <PanelHeading title="חיבורי מערכת" subtitle="סטטוס בזמן אמת" />
          <div className="integration-list">
            {checks.map(check => <IntegrationRow key={check.name} check={check} />)}
            {!checks.length && <EmptyState text="אין עדיין חיבורי מערכת לבדיקה." />}
          </div>
        </section>
        <section className="panel">
          <PanelHeading title="פעילות אחרונה" subtitle="יומן פעולות מנהל" />
          <AuditList entries={overview?.recentAudit || []} compact />
        </section>
      </div>
      <p className="subtle-footnote"><HelpCircle size={15} /> סטטוס "לא הוגדר" פירושו שסודות הספק או מזהי השירות עדיין לא הוזנו ב־Render.</p>
    </>
  );
}

function SummaryCard({ icon: Icon, label, value, detail, tone }: { icon: typeof Activity; label: string; value: string; detail: string; tone: string }) {
  return <div className="summary-card"><div className={`summary-icon ${tone}`}><Icon size={19} /></div><div className="summary-label">{label}</div><strong className="summary-value">{value}</strong><small>{detail}</small></div>;
}

function PanelHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="panel-heading"><div><h2>{title}</h2><small>{subtitle}</small></div><ChevronDown size={16} /></div>;
}

function IntegrationRow({ check }: { check: IntegrationCheck }) {
  const labels: Record<string, string> = {
    passenger_site: 'אתר נוסעים · Netlify',
    driver_site: 'אתר נהגים · Netlify',
    admin_site: 'אתר ניהול · Netlify',
    bridge_health: 'WhatsApp Bridge · Render',
    gas_health: 'Google Apps Script',
    render_bridge: 'Render Management API',
    firebase_database: 'Firebase Realtime Database',
    netlify_passenger: 'Netlify API · נוסעים',
    netlify_driver: 'Netlify API · נהגים',
    netlify_admin: 'Netlify API · ניהול'
  };
  return (
    <div className="integration-row">
      <div className="integration-icon"><Database size={16} /></div>
      <div className="integration-copy"><strong>{labels[check.name] || check.name}</strong><small>{check.details?.url ? String(check.details.url) : check.name.replaceAll('_', ' ')}</small></div>
      <StatusBadge status={check.status} />
    </div>
  );
}

function ContentPage({ user, onNotice }: { user: User; onNotice: (notice: Notice) => void }) {
  const [site, setSite] = useState<SiteKey>('passenger');
  const [entries, setEntries] = useState<Record<string, ContentEntry>>({});
  const [selectedKey, setSelectedKey] = useState('');
  const [draftKey, setDraftKey] = useState('');
  const [draftValue, setDraftValue] = useState('');
  const [busy, setBusy] = useState(false);

  const loadContent = useCallback(async () => {
    setBusy(true);
    try {
      const response = await masterApi.getContent(user, site);
      setEntries(response.content);
      setSelectedKey('');
      setDraftKey('');
      setDraftValue('');
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'טעינת התוכן נכשלה.' });
    } finally {
      setBusy(false);
    }
  }, [user, site, onNotice]);

  useEffect(() => { void loadContent(); }, [loadContent]);
  const selected = selectedKey ? entries[selectedKey] : undefined;

  const chooseEntry = (key: string) => {
    setSelectedKey(key);
    setDraftKey(key);
    setDraftValue(entries[key]?.value || '');
  };

  const save = async () => {
    if (!draftKey.trim()) return onNotice({ kind: 'error', text: 'נדרש מפתח תוכן.' });
    setBusy(true);
    try {
      const result = await masterApi.saveContent(user, site, draftKey.trim(), draftValue, selected?.revision || 0);
      setEntries(current => ({ ...current, [result.key]: result }));
      setSelectedKey(result.key);
      onNotice({ kind: 'success', text: `התוכן נשמר עבור ${siteLabels[site]}.` });
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'שמירת התוכן נכשלה.' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm(`למחוק את ${selectedKey}?`)) return;
    setBusy(true);
    try {
      await masterApi.deleteContent(user, site, selectedKey, selected.revision);
      const next = { ...entries };
      delete next[selectedKey];
      setEntries(next);
      setSelectedKey('');
      setDraftKey('');
      setDraftValue('');
      onNotice({ kind: 'success', text: 'רשומת התוכן נמחקה.' });
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'מחיקת התוכן נכשלה.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeading eyebrow="MASTER / CONTENT" title="ניהול תוכן רב־אתרי" description="עריכת ערכי תוכן מאומתים ומופרדים לפי אתר. כל שינוי נשמר ב־Firebase ומתועד ביומן ביקורת." />
      <div className="content-notice"><AlertTriangle size={17} /><span>האתרים צורכים תוכן רק למפתחות נתמכים: נוסעים — טקסטי אזור הפתיחה בכל שפה; נהגים — כותרת והסבר במסך הכניסה; ניהול — שורת המיתוג במסך הכניסה. יש להפעיל VITE_MASTER_CONTENT_ENABLED ולפרוס מחדש כל אתר כדי להחיל עדכונים. יתר המפתחות אינם נשלחים ללקוחות.</span></div>
      <div className="content-workspace">
        <section className="panel content-list-panel">
          <div className="content-list-toolbar">
            <label htmlFor="site-select">אתר יעד</label>
            <select id="site-select" value={site} onChange={event => setSite(event.target.value as SiteKey)}>
              {siteKeys.map(key => <option value={key} key={key}>{siteLabels[key]}</option>)}
            </select>
            <button className="icon-button" onClick={() => void loadContent()} disabled={busy} aria-label="טעינה מחדש"><RefreshCw size={16} /></button>
          </div>
          <div className="content-entry-list">
            {Object.entries(entries).map(([key, entry]) => (
              <button key={key} className={`content-entry ${selectedKey === key ? 'selected' : ''}`} onClick={() => chooseEntry(key)}>
                <FileText size={16} /><span><strong>{key}</strong><small>עדכון {entry.updatedAt ? new Date(entry.updatedAt).toLocaleString('he-IL') : '—'}</small></span><ArrowUpRight size={14} />
              </button>
            ))}
            {!Object.keys(entries).length && !busy && <EmptyState text="אין ערכי תוכן עדיין. אפשר ליצור מפתח חדש בטופס." />}
            {busy && <div className="inline-loading"><Loader2 className="spinning" size={20} /> טוען נתונים...</div>}
          </div>
        </section>
        <section className="panel editor-panel">
          <PanelHeading title={selectedKey ? 'עריכת רשומה' : 'רשומת תוכן חדשה'} subtitle={`${siteLabels[site]} · API content registry`} />
          <label className="field-label" htmlFor="content-key">מפתח רשומה</label>
          <input id="content-key" list="master-supported-content-keys" value={draftKey} disabled={Boolean(selectedKey)} onChange={event => setDraftKey(event.target.value)} placeholder="בחר מפתח נתמך מהרשימה" dir="ltr" />
          <datalist id="master-supported-content-keys">
            {PUBLIC_CONTENT_KEYS[site].map(key => <option value={key} key={key} />)}
          </datalist>
          <label className="field-label" htmlFor="content-value">טקסט</label>
          <textarea id="content-value" value={draftValue} onChange={event => setDraftValue(event.target.value)} maxLength={20_000} rows={10} placeholder="הזן תוכן טקסטואלי בלבד" />
          <div className="editor-meta"><span>{draftValue.length.toLocaleString('he-IL')} / 20,000</span><span>עדכון גרסה אופטימיסטי</span></div>
          <div className="editor-actions">
            <button className="primary-button" onClick={() => void save()} disabled={busy || !draftKey.trim()}><Save size={16} /> שמירת תוכן</button>
            {selectedKey && <button className="danger-button" onClick={() => void remove()} disabled={busy}><X size={16} /> מחיקה</button>}
          </div>
        </section>
      </div>
    </>
  );
}

function DeploymentsPage({ user, onNotice }: { user: User; onNotice: (notice: Notice) => void }) {
  const [site, setSite] = useState<SiteKey>('passenger');
  const [deployments, setDeployments] = useState<Array<Record<string, unknown>>>([]);
  const [bridgeDeployments, setBridgeDeployments] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);

  const loadDeployments = useCallback(async () => {
    setBusy(true);
    try {
      const [siteResult, bridgeResult] = await Promise.all([
        masterApi.getNetlifyDeployments(user, site),
        masterApi.getRenderDeployments(user)
      ]);
      setDeployments(siteResult.deployments);
      setBridgeDeployments(bridgeResult.deployments);
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'טעינת הפריסות נכשלה.' });
    } finally {
      setBusy(false);
    }
  }, [user, site, onNotice]);

  useEffect(() => { void loadDeployments(); }, [loadDeployments]);
  const deploySite = async () => {
    if (!window.confirm(`לשלוח בקשת פריסה ל${siteLabels[site]}?`)) return;
    setBusy(true);
    try {
      const result = await masterApi.deployNetlify(user, site);
      onNotice({ kind: 'success', text: `בקשת פריסה נשלחה: ${String(result.deployment.deployId || 'נוצרה')}.` });
      await loadDeployments();
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'הפריסה נכשלה.' });
    } finally {
      setBusy(false);
    }
  };
  const deployBridge = async () => {
    if (!window.confirm('להפעיל פריסה חדשה של WhatsApp Bridge ב־Render?')) return;
    setBusy(true);
    try {
      const result = await masterApi.deployRender(user);
      onNotice({ kind: 'success', text: `בקשת פריסת Bridge נשלחה: ${String(result.deployment.deployId || 'נוצרה')}.` });
      await loadDeployments();
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'פריסת Render נכשלה.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeading eyebrow="MASTER / RELEASE CONTROL" title="פריסות ושחרורים" description="הפעלת פריסה מבוקרת לאתרי Netlify ולשירות Bridge ב־Render." action={<button className="secondary-button" onClick={() => void loadDeployments()} disabled={busy}><RefreshCw size={16} /> רענון</button>} />
      <div className="content-notice warning"><AlertTriangle size={17} /><span>פעולת פריסה משפיעה על מערכת חיה. כל בקשה מחייבת אישור נוסף, הרשאת שרת ו־API token שמוגדר ב־Render.</span></div>
      <div className="deployment-grid">
        <section className="panel deployment-panel">
          <PanelHeading title="אתרי Netlify" subtitle="פריסה לפי אתר" />
          <div className="deploy-control">
            <select aria-label="בחירת אתר לפריסה" value={site} onChange={event => setSite(event.target.value as SiteKey)}>
              {siteKeys.map(key => <option value={key} key={key}>{siteLabels[key]}</option>)}
            </select>
            <button className="primary-button" onClick={() => void deploySite()} disabled={busy}><Rocket size={16} /> בקשת פריסה</button>
          </div>
          <DeploymentList deployments={deployments} emptyText="אין פריסות להצגה או שהחיבור לא הוגדר." />
        </section>
        <section className="panel deployment-panel">
          <PanelHeading title="WhatsApp Bridge" subtitle="Render · שירות נפרד" />
          <div className="bridge-release-card"><div className="summary-icon violet"><Bot size={20} /></div><div><strong>Bridge Production</strong><small>נפרס בנפרד מאתרי Netlify</small></div><button className="primary-button" onClick={() => void deployBridge()} disabled={busy}><Rocket size={16} /> פריסת Bridge</button></div>
          <DeploymentList deployments={bridgeDeployments} emptyText="אין פריסות להצגה או שהחיבור לא הוגדר." />
        </section>
      </div>
    </>
  );
}

function DeploymentList({ deployments, emptyText }: { deployments: Array<Record<string, unknown>>; emptyText: string }) {
  if (!deployments.length) return <EmptyState text={emptyText} />;
  return (
    <div className="deployment-list">
      {deployments.slice(0, 8).map((deployment, index) => (
        <div className="deployment-row" key={String(deployment.id || index)}>
          <span className={`deployment-state ${String(deployment.state || deployment.status || '').toLowerCase()}`}>{String(deployment.state || deployment.status || 'unknown')}</span>
          <span className="deployment-id">{String(deployment.id || '—').slice(0, 14)}</span>
          <small>{deployment.createdAt ? new Date(String(deployment.createdAt)).toLocaleString('he-IL') : '—'}</small>
          {typeof deployment.deployUrl === 'string' && <a href={deployment.deployUrl} target="_blank" rel="noreferrer" aria-label="צפייה בפריסה"><ArrowUpRight size={15} /></a>}
        </div>
      ))}
    </div>
  );
}

function DiagnosticsPage({ user, onNotice }: { user: User; onNotice: (notice: Notice) => void }) {
  const [checks, setChecks] = useState<IntegrationCheck[]>([]);
  const [generatedAt, setGeneratedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    try {
      const result = await masterApi.getDiagnostics(user);
      setChecks(result.checks);
      setGeneratedAt(result.generatedAt);
    } catch (error) {
      onNotice({ kind: 'error', text: error instanceof Error ? error.message : 'אבחון המערכת נכשל.' });
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void refresh(); }, [user]);
  const grouped = useMemo(() => ({
    sites: checks.filter(item => item.name.endsWith('_site')),
    backend: checks.filter(item => ['bridge_health', 'render_bridge', 'gas_health'].includes(item.name)),
    data: checks.filter(item => item.name === 'firebase_database'),
    providers: checks.filter(item => item.name.startsWith('netlify_'))
  }), [checks]);

  return (
    <>
      <PageHeading eyebrow="MASTER / DIAGNOSTICS" title="אבחון מערכת" description="בדיקות זמינות וחיבורי API — עם תוצאת בדיקה מפורשת ומועד עדכון." action={<button className="secondary-button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={16} className={busy ? 'spinning' : ''} /> הרץ בדיקה</button>} />
      <div className="diagnostic-timestamp"><Wifi size={15} /> בדיקה אחרונה: {generatedAt ? new Date(generatedAt).toLocaleString('he-IL') : 'טרם בוצעה'}</div>
      <div className="diagnostic-groups">
        <DiagnosticGroup title="אתרים" checks={grouped.sites} />
        <DiagnosticGroup title="Backend ותורים" checks={grouped.backend} />
        <DiagnosticGroup title="נתונים" checks={grouped.data} />
        <DiagnosticGroup title="Provider APIs" checks={grouped.providers} />
      </div>
      <p className="subtle-footnote"><HelpCircle size={15} /> הבדיקות משתמשות בכתובות ובסודות שהוגדרו בשרת. בדיקת HTTP מעידה על זמינות endpoint בלבד, לא על תקינות כל זרימת העסק.</p>
    </>
  );
}

function DiagnosticGroup({ title, checks }: { title: string; checks: IntegrationCheck[] }) {
  return (
    <section className="panel diagnostic-panel">
      <PanelHeading title={title} subtitle={`${checks.length} חיבורים`} />
      <div className="integration-list">{checks.map(check => <IntegrationRow key={check.name} check={check} />)}{!checks.length && <EmptyState text="אין חיבורים בקבוצה זו." />}</div>
    </section>
  );
}

function AuditPage({ entries }: { entries: AuditEntry[] }) {
  return (
    <>
      <PageHeading eyebrow="MASTER / AUDIT TRAIL" title="יומן ביקורת" description="פעולות תוכן ופריסה מתועדות עם משתמש, יעד, תוצאה ומועד." />
      <section className="panel audit-panel">
        <PanelHeading title="פעולות אחרונות" subtitle={`מוצגות עד ${entries.length} רשומות`} />
        <AuditList entries={entries} />
      </section>
      <p className="subtle-footnote"><ShieldCheck size={15} /> היסטוריית התוכן נשמרת יחד עם כל אתר; יומן האירועים הראשי מוגבל לרשומות האחרונות ב־Firebase.</p>
    </>
  );
}

function AuditList({ entries, compact = false }: { entries: AuditEntry[]; compact?: boolean }) {
  if (!entries.length) return <EmptyState text="לא נרשמו פעולות עדיין." />;
  return (
    <div className={`audit-list ${compact ? 'compact' : ''}`}>
      {entries.map((entry, index) => (
        <div className="audit-row" key={entry.id || index}>
          <span className={`audit-indicator ${entry.result === 'success' ? 'success' : 'failed'}`}>{entry.result === 'success' ? <Check size={14} /> : <AlertTriangle size={14} />}</span>
          <div className="audit-main"><strong>{entry.action}</strong><small>{entry.target} · {entry.actorEmail || entry.actorUid}</small></div>
          <time>{entry.timestamp ? new Date(entry.timestamp).toLocaleString('he-IL') : '—'}</time>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><div><FileText size={20} /></div><span>{text}</span></div>;
}

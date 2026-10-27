import React from 'react';
import { Link } from 'react-router-dom';
import { SeoMeta } from '../components/SeoMeta';
import { Activity, ArrowLeft, CalendarClock, CircleDollarSign, History, MapPin, UserRound } from 'lucide-react';
import { PASSENGER_ROUTES } from '../config/routes';
import { usePassengerI18n } from '../config/passengerI18n';

const rideFeatures = [
  {
    icon: MapPin,
    title: 'מגדירים מסלול',
    description: 'מזינים נקודת איסוף ויעד, ויכולים להוסיף כתובות מדויקות והערות לנהג.'
  },
  {
    icon: CalendarClock,
    title: 'בוחרים מועד',
    description: 'מציינים תאריך ושעה ומעדכנים את מספר הנוסעים ופרטי המטען.'
  },
  {
    icon: CircleDollarSign,
    title: 'בודקים מחיר',
    description: 'רואים את פרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.'
  },
  {
    icon: Activity,
    title: 'עוקבים אחרי ההזמנה',
    description: 'לאחר יצירת הזמנה אפשר לראות את הסטטוס ואת פרטי הנהג הזמינים.'
  },
  {
    icon: History,
    title: 'חוזרים לפרטים',
    description: 'בפרופיל הנוסע אפשר לעיין בהיסטוריית הנסיעות ובהתראות שנשמרו בחשבון.'
  },
  {
    icon: UserRound,
    title: 'מנהלים פרופיל',
    description: 'פרטי החשבון והעדפות הנוסע מרוכזים באזור אישי אחד.'
  }
];

export const CompareTaxis: React.FC = () => {
  const { t, direction } = usePassengerI18n();
  return (
  <div className="passenger-public-page min-h-screen bg-slate-50 text-slate-900 pb-16" dir={direction}>
    <SeoMeta
      title={t('אפשרויות הנסיעה ב-TAXIPRO')}
      description={t('הכירו את שלבי הזמנת הנסיעה ב-TAXIPRO: מסלול, מועד, פרטי מחיר, מעקב ופרופיל נוסע.')}
      schemaData={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": t('אפשרויות הנסיעה ב-TAXIPRO'),
        "description": t('סקירה של אפשרויות הזמנת הנסיעה והמעקב הזמינות לנוסעים.')
      }}
    />

    <header className="bg-slate-950 text-white relative overflow-hidden">
      <div className="absolute -left-20 -top-24 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" aria-hidden="true" />
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 relative">
        <Link to={PASSENGER_ROUTES.home} className="inline-flex min-h-11 items-center gap-2 text-slate-200 hover:text-white font-bold text-sm mb-12">
          <ArrowLeft size={17} aria-hidden="true" />
          {t('חזרה לעמוד הראשי')}
        </Link>
        <div className="max-w-3xl pb-12 sm:pb-20">
          <p className="text-amber-300 text-sm font-black tracking-widest mb-3">{t('TAXIPRO · מידע לנוסעים')}</p>
          <h1 className="text-4xl sm:text-6xl font-black leading-tight mb-5">{t('כל פרטי הנסיעה.')}<br /><span className="text-amber-300">{t('במקום אחד.')}</span></h1>
          <p className="text-slate-200 text-base sm:text-lg leading-relaxed max-w-2xl">
            {t('מהזנת המסלול ועד עדכוני ההזמנה — כך נראים השלבים והכלים הזמינים לנוסעי TAXIPRO.')}
          </p>
        </div>
      </div>
    </header>

    <main className="max-w-6xl mx-auto px-5 sm:px-8 -mt-6 relative">
      <section aria-label={t('אפשרויות הנסיעה')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rideFeatures.map(({ icon: Icon, title, description }, index) => (
          <article key={title} className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-lg shadow-slate-900/5">
            <div className="flex items-start justify-between gap-4 mb-6">
              <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center">
                <Icon size={22} aria-hidden="true" />
              </div>
              <span className="text-xs font-black text-slate-500">{String(index + 1).padStart(2, '0')} / 06</span>
            </div>
            <h2 className="text-xl font-black text-slate-950 mb-2">{t(title)}</h2>
            <p className="text-slate-700 leading-relaxed text-sm">{t(description)}</p>
          </article>
        ))}
      </section>

      <p className="max-w-3xl mx-auto mt-6 text-center text-xs leading-relaxed text-slate-600">
        {t('האפשרויות והפרטים שיוצגו עשויים להשתנות בהתאם למסלול ולמצב ההזמנה.')}
      </p>

      <section className="mt-8 sm:mt-12 bg-slate-900 text-white rounded-3xl p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black mb-2">{t('רוצים להתחיל לתכנן?')}</h2>
          <p className="text-slate-200 leading-relaxed">{t('מלאו את פרטי המסלול כדי לראות את השלבים הבאים.')}</p>
        </div>
        <Link to={PASSENGER_ROUTES.order} className="inline-flex min-h-12 items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 px-5 rounded-xl font-black transition-colors shrink-0">
          {t('להזמנת נסיעה')} <ArrowLeft size={17} aria-hidden="true" />
        </Link>
      </section>
    </main>
  </div>
  );
};

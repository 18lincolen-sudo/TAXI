import React from 'react';
import { Link } from 'react-router-dom';
import { SeoMeta } from '../components/SeoMeta';
import { ArrowLeft, CalendarClock, CircleDollarSign, History, MapPinned } from 'lucide-react';
import { PASSENGER_ROUTES } from '../config/routes';
import { usePassengerI18n } from '../config/passengerI18n';
import { PassengerPublicFooter } from '../components/PassengerPublicFooter';

const services = [
    {
        title: 'הזמנת נסיעה',
        description: 'מזינים כתובות איסוף ויעד, מוסיפים הערות שימושיות לנהג ושולחים בקשת נסיעה דרך האתר.',
        icon: MapPinned,
        label: '01'
    },
    {
        title: 'תכנון מועד',
        description: 'אפשר לציין מועד רצוי, מספר נוסעים וכמות מזוודות כדי לרכז את פרטי הנסיעה בבקשה.',
        icon: CalendarClock,
        label: '02'
    },
    {
        title: 'בדיקת פרטי המחיר',
        description: 'בודקים אומדן מחיר שחושב לפי פרטי המסלול לפני שליחת הבקשה. האומדן אינו מחיר סופי מובטח.',
        icon: CircleDollarSign,
        label: '03'
    },
    {
        title: 'מעקב והיסטוריה',
        description: 'במסך המעקב מוצגים הסטטוס ופרטי הנהג כשהם זמינים; בפרופיל אפשר לעיין בהיסטוריית הנסיעות.',
        icon: History,
        label: '04'
    }
];

export const Services: React.FC = () => {
    const { t, direction } = usePassengerI18n();
    return (
    <div className="passenger-public-page min-h-screen bg-slate-50 font-sans" dir={direction}>
        <SeoMeta
            title={`${t('השירותים שלנו')} | TAXIPRO`}
            description={t('הזמנת נסיעה, בחירת מועד, בדיקת פרטי מחיר ומעקב אחר סטטוס ההזמנה באמצעות TAXIPRO.')}
            canonicalUrl="https://taxi-pro-il.netlify.app/services"
        />
        <header className="bg-white border-b border-slate-200">
            <div className="max-w-6xl mx-auto px-5 pt-20 pb-8 sm:px-8 sm:py-12">
                <Link to={PASSENGER_ROUTES.home} className="inline-flex min-h-11 items-center gap-2 text-slate-700 hover:text-slate-950 font-bold text-sm mb-10">
                    <ArrowLeft size={17} aria-hidden="true" />
                    {t('חזרה לעמוד הראשי')}
                </Link>
                <p className="text-amber-800 text-sm font-black tracking-widest mb-3">{t('שירותי נוסעים · TAXIPRO')}</p>
                <h1 className="text-4xl sm:text-5xl font-black text-slate-950 mb-4">{t('כלי נסיעה, בלי סימני שאלה מיותרים.')}</h1>
                <p className="text-slate-700 max-w-2xl text-base sm:text-lg leading-relaxed">
                    {t('מהזנת המסלול ועד בדיקת עדכוני ההזמנה: אלה הכלים הזמינים לנוסעי TAXIPRO באתר.')}
                </p>
            </div>
        </header>

        <main className="max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-14">
            <section aria-label={t('אפשרויות הנסיעה')} className="grid gap-4 sm:grid-cols-2">
                {services.map(({ title, description, icon: Icon, label }) => (
                    <article key={title} className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex items-start justify-between gap-4 mb-6">
                            <div className="w-12 h-12 rounded-2xl bg-slate-950 text-amber-300 flex items-center justify-center">
                                <Icon size={23} aria-hidden="true" />
                            </div>
                            <span className="text-sm font-black text-slate-500">{label} / 04</span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-slate-950 mb-3">{t(title)}</h2>
                        <p className="text-slate-700 leading-relaxed">{t(description)}</p>
                    </article>
                ))}
            </section>

            <section className="mt-8 sm:mt-12 bg-slate-950 text-white rounded-3xl p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-black mb-2">{t('מתחילים בהזמנה?')}</h2>
                    <p className="text-slate-200">{t('הזינו את פרטי המסלול כדי לראות את השלבים הבאים.')}</p>
                </div>
                <Link to={PASSENGER_ROUTES.order} className="inline-flex min-h-12 items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 px-6 rounded-xl font-black transition-colors shrink-0">
                    {t('להזמנת נסיעה עכשיו')} <ArrowLeft size={17} aria-hidden="true" />
                </Link>
            </section>
        </main>
        <PassengerPublicFooter />
    </div>
    );
};

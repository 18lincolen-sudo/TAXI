import React from 'react';
import { Link } from 'react-router-dom';
import { SeoMeta } from '../components/SeoMeta';
import { ArrowLeft, CarFront, CircleDollarSign, MapPin, ShieldCheck } from 'lucide-react';
import { PASSENGER_ROUTES } from '../config/routes';
import { usePassengerI18n } from '../config/passengerI18n';
import { PassengerPublicFooter } from '../components/PassengerPublicFooter';

const principles = [
    {
        icon: MapPin,
        title: 'שקיפות לפני שמתחייבים',
        description: 'רואים את פרטי המסלול ואת אומדן המחיר לפני ששולחים בקשת הזמנה — לא אחרי.'
    },
    {
        icon: CircleDollarSign,
        title: 'בלי תלות בטלפון ובהמתנה',
        description: 'ממלאים ושולחים את פרטי הבקשה באתר, בלי להמתין למענה בקו טלפוני. זמן קבלת המענה מהנהג עשוי להשתנות.'
    },
    {
        icon: ShieldCheck,
        title: 'ביטחון עד שהמונית מגיעה',
        description: 'אחרי שליחת ההזמנה אפשר לעקוב אחר הסטטוס ולבדוק פרטי נהג ומיקום כשהם זמינים.'
    }
];

export const About: React.FC = () => {
    const { t, direction } = usePassengerI18n();
    return (
    <div className="passenger-public-page min-h-screen bg-slate-50 font-sans pb-16" dir={direction}>
        <SeoMeta
            title={`${t('אודות TAXIPRO')} | ${t('הזמנת נסיעה')} · ${t('מעקב נסיעה')}`}
            description={t('הכירו את הסיבה להקמת TAXIPRO ואת העקרונות שמנחים את חוויית הזמנת הנסיעה: שקיפות, פשטות ועדכונים כשהם זמינים.')}
            canonicalUrl="https://taxi-pro-il.netlify.app/about"
            schemaData={{
                "@type": "AboutPage",
                "@id": "https://taxi-pro-il.netlify.app/about#webpage",
                "mainEntity": {
                    "@type": "Organization",
                    "name": "TAXIPRO",
                    "description": t("אתר להזמנת נסיעות שמציג פרטי מסלול, אומדן מחיר ועדכוני הזמנה.")
                }
            }}
        />

        <header className="bg-slate-950 text-white relative overflow-hidden">
            <div className="absolute -left-20 -top-20 w-72 h-72 rounded-full bg-amber-400/10 blur-3xl" aria-hidden="true" />
            <div className="max-w-6xl mx-auto px-5 pt-20 pb-8 sm:px-8 sm:py-12 relative">
                <Link to={PASSENGER_ROUTES.home} className="inline-flex min-h-11 items-center gap-2 text-slate-200 hover:text-white font-bold text-sm mb-12">
                    <ArrowLeft size={17} aria-hidden="true" />
                    {t('חזרה לעמוד הראשי')}
                </Link>
                <div className="max-w-3xl pb-12 sm:pb-20">
                    <div className="w-12 h-12 bg-amber-400 text-slate-950 rounded-2xl flex items-center justify-center mb-6">
                        <CarFront size={24} aria-hidden="true" />
                    </div>
                    <p className="text-amber-300 text-sm font-black tracking-widest mb-3">{t('TAXIPRO · הדרך שלך')}</p>
                    <h1 className="text-4xl sm:text-6xl font-black leading-tight mb-5">{t('הקמנו את TAXIPRO כי הזמנת מונית לא צריכה להיות ניחוש.')}</h1>
                    <p className="text-slate-200 text-base sm:text-lg leading-relaxed max-w-2xl">
                        {t('רצינו שכל נוסע בישראל יידע מראש מה המסלול ומה האומדן למחיר, ויוכל לבדוק מתי המונית בדרך כשמידע כזה זמין — בלי להתקשר לתחנה ובלי לחכות למענה. TAXIPRO מרכזת את פרטי ההזמנה והעדכונים הזמינים במקום אחד, כדי שיהיה קל להבין מה השלב הבא.')}
                    </p>
                </div>
            </div>
        </header>

        <main className="max-w-6xl mx-auto px-5 sm:px-8 -mt-6 relative">
            <section aria-label={t('עקרונות השירות')} className="grid gap-4 md:grid-cols-3">
                {principles.map(({ icon: Icon, title, description }, index) => (
                    <article key={title} className="bg-white rounded-2xl p-6 sm:p-7 border border-slate-200 shadow-lg shadow-slate-900/5">
                        <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center mb-5">
                            <Icon size={22} aria-hidden="true" />
                        </div>
                        <p className="text-xs font-black text-amber-800 mb-2">0{index + 1} · {t('למה TAXIPRO')}</p>
                        <h2 className="text-xl font-black text-slate-950 mb-2">{t(title)}</h2>
                        <p className="text-slate-700 leading-relaxed text-sm">{t(description)}</p>
                    </article>
                ))}
            </section>

            <section className="mt-8 sm:mt-12 bg-slate-900 text-white rounded-3xl p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-black mb-2">{t('מוכנים לתכנן את הנסיעה?')}</h2>
                    <p className="text-slate-200 leading-relaxed">{t('אפשר להתחיל בהזמנה או להכיר את האפשרויות לנוסעים.')}</p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                    <Link to={PASSENGER_ROUTES.order} className="inline-flex min-h-12 items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 px-5 rounded-xl font-black transition-colors">
                        {t('להזמנת נסיעה עכשיו')} <ArrowLeft size={17} aria-hidden="true" />
                    </Link>
                    <Link to={PASSENGER_ROUTES.services} className="inline-flex min-h-12 items-center justify-center border border-white/30 hover:bg-white/10 px-5 rounded-xl font-bold transition-colors">
                        {t('לשירותים')}
                    </Link>
                </div>
            </section>
        </main>
        <PassengerPublicFooter />
    </div>
    );
};

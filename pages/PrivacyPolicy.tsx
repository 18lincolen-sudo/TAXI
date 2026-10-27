import React from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Database, MapPin, ShieldCheck, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePassengerI18n } from '../config/passengerI18n';

const informationGroups = [
    {
        icon: UserRound,
        title: 'פרטי נוסע וחשבון',
        details: 'שם, מספר טלפון, פרטי פרופיל וקוד אימות חד-פעמי בתהליך הכניסה. פרטי טלפון, פרופיל ואסימון התחברות נשמרים גם בדפדפן כדי לאפשר שימוש חוזר בפרטים.'
    },
    {
        icon: MapPin,
        title: 'פרטי נסיעה ומיקום',
        details: 'כתובות איסוף ויעד, קואורדינטות שנבחרו או התקבלו ממיקום המכשיר, מועד הנסיעה, הערות, מספר נוסעים ומטען, מספר טיסה ואמצעי תשלום שנבחר.'
    },
    {
        icon: Database,
        title: 'מידע על השירות',
        details: 'בקשות להצעת מחיר וליצירת הזמנה, מזהה וסטטוס הזמנה, היסטוריית נסיעות, ודירוג או משוב שנשלחו דרך הממשק.'
    }
];

export const PrivacyPolicy: React.FC = () => {
    const navigate = useNavigate();
    const { t, direction } = usePassengerI18n();

    return (
        <div className="passenger-public-page min-h-screen bg-slate-50 px-4 py-8 sm:px-6 sm:py-12" dir={direction}>
            <div className="mx-auto max-w-4xl overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
                <header className="relative overflow-hidden bg-slate-950 px-6 py-10 text-white sm:px-10 sm:py-14">
                    <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />
                    <div className="absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" />
                    <div className="relative mx-auto max-w-2xl text-center">
                        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-cyan-200">
                            <ShieldCheck size={32} aria-hidden="true" />
                        </div>
                        <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/30 bg-amber-200/10 px-4 py-2 text-sm font-bold text-amber-100">
                            <AlertTriangle size={16} aria-hidden="true" />
                            {t('טיוטה לעיון ולאישור משפטי')}
                        </span>
                        <h1 className="mt-5 text-3xl font-black tracking-tight sm:text-4xl">{t('פרטיות נוסעים')}</h1>
                        <p className="mt-4 text-base leading-7 text-slate-300 sm:text-lg">
                            {t('מידע ראשוני על הפרטים שהממשק מבקש לצורך הזמנה, התחברות ושימוש בשירות.')}
                        </p>
                    </div>
                </header>

                <main className="space-y-8 px-5 py-7 text-start text-slate-700 sm:px-10 sm:py-10">
                    <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 sm:p-6">
                        <h2 className="flex items-center gap-2 text-base font-extrabold sm:text-lg">
                            <AlertTriangle size={20} aria-hidden="true" />
                            {t('חשוב: זו אינה מדיניות מאושרת')}
                        </h2>
                        <p className="mt-2 text-sm leading-6 sm:text-base">
                            {t('הטקסט הוא טיוטה שנבנתה לפי המידע הגלוי בממשק בלבד. יש לאמת ולהשלים את הפרטים מול מפעיל השירות וייעוץ משפטי לפני פרסום או הסתמכות עליו.')}
                        </p>
                    </section>

                    <section aria-labelledby="privacy-data-title">
                        <h2 id="privacy-data-title" className="text-xl font-black text-slate-950 sm:text-2xl">
                            {t('איזה מידע הממשק עשוי לעבד?')}
                        </h2>
                        <div className="mt-4 grid gap-4 md:grid-cols-3">
                            {informationGroups.map(({ icon: Icon, title, details }) => (
                                <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800">
                                        <Icon size={22} aria-hidden="true" />
                                    </div>
                                    <h3 className="font-extrabold text-slate-950">{t(title)}</h3>
                                    <p className="mt-2 text-sm leading-6 text-slate-600">{t(details)}</p>
                                </article>
                            ))}
                        </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
                        <h2 className="text-xl font-black text-slate-950">{t('לשם מה נדרש המידע?')}</h2>
                        <ul className="mt-3 list-disc space-y-2 ps-5 text-sm leading-6 sm:text-base">
                            <li>{t('אימות מספר הטלפון וניהול פרטי פרופיל הנוסע.')}</li>
                            <li>{t('חישוב מחיר, שליחת בקשת נסיעה, תיאום ועדכון סטטוס ההזמנה.')}</li>
                            <li>{t('הצגת היסטוריית נסיעות וקבלת דירוג או משוב, כאשר נעשה בהם שימוש.')}</li>
                        </ul>
                    </section>

                    <section>
                        <h2 className="text-xl font-black text-slate-950">{t('מיקום ושירותים חיצוניים')}</h2>
                        <p className="mt-3 text-sm leading-6 sm:text-base">
                            {t('בטופס ההזמנה ניתן לבחור כתובות ולהשתמש בפעולת איתור המיקום הנוכחי. בעת בחירת כתובת נעשה שימוש בשירות Google Maps/Places כפי שמוטמע בממשק. יש לאמת אילו נתונים מועברים לספקי המפות, לשרת המערכת ולספקי הודעות או תשלומים, ולפרט זאת במדיניות המאושרת.')}
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-black text-slate-950">{t('שמירה, גישה ובקשות בנושא מידע')}</h2>
                        <p className="mt-3 text-sm leading-6 sm:text-base">
                            {t('פרטי טלפון, פרופיל ואסימון התחברות נשמרים בדפדפן של המכשיר. הממשק שולח בקשות הקשורות לחשבון ולהזמנות לשרת השירות; מהקוד של הממשק לבדו אי אפשר לקבוע את תקופת השמירה בשרת, הרשאות הגישה, אופן המחיקה או הליך הטיפול בבקשות נוסעים.')}
                        </p>
                    </section>

                    <section className="rounded-2xl border border-slate-200 p-5 sm:p-6">
                        <h2 className="text-xl font-black text-slate-950">{t('להשלמה לפני פרסום')}</h2>
                        <ul className="mt-3 list-disc space-y-2 ps-5 text-sm leading-6 sm:text-base">
                            <li>{t('שם מפעיל השירות ופרטי קשר לפניות בנושא פרטיות.')}</li>
                            <li>{t('תקופות שמירה ומחיקה, אופן הטיפול בבקשות נוסעים והגורמים המורשים לגשת למידע.')}</li>
                            <li>{t('רשימת ספקי השירות והמידע שמועבר אליהם, לרבות פרטי נסיעה המועברים לנהג שהוקצה.')}</li>
                            <li>{t('בדיקה משפטית של מטרות העיבוד, זכויות הנוסעים, נוסח ההסכמה והדין החל.')}</li>
                        </ul>
                    </section>

                    <footer className="flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm font-semibold text-slate-500">{t('טיוטה — מועד אישור יתווסף לאחר השלמת הבדיקה.')}</p>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 font-bold text-slate-800 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
                            >
                                <ArrowRight size={18} aria-hidden="true" />
                                {t('חזרה')}
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate('/')}
                                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 font-bold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
                            >
                                {t('לדף הבית')}
                                <ArrowLeft size={18} aria-hidden="true" />
                            </button>
                        </div>
                    </footer>
                </main>
            </div>
        </div>
    );
};

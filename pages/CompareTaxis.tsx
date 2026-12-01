import React from 'react';
import { Link } from 'react-router-dom';
import { SeoMeta } from '../components/SeoMeta';
import { ArrowLeft } from 'lucide-react';
import { PASSENGER_ROUTES } from '../config/routes';
import { usePassengerI18n } from '../config/passengerI18n';
import { PassengerPublicFooter } from '../components/PassengerPublicFooter';

const comparisonRows = [
  {
    criterion: 'איך שולחים בקשת נסיעה?',
    taxipro: 'ממלאים באתר את פרטי האיסוף, היעד והנסיעה.',
    phone: 'מוסרים את פרטי הנסיעה בשיחה עם התחנה.',
    street: 'עוצרים מונית פנויה ומסכמים את פרטי הנסיעה מול הנהג.'
  },
  {
    criterion: 'בדיקת מחיר לפני אישור',
    taxipro: 'אומדן מחיר מוצג לפני שליחת הבקשה; הוא עשוי להשתנות ואינו מחיר סופי מובטח.',
    phone: 'המידע על המחיר תלוי בתחנה ובנסיעה; כדאי לברר מראש.',
    street: 'המחיר אינו מוצג מראש באתר; כדאי לברר מול הנהג לפני הנסיעה.'
  },
  {
    criterion: 'זמן המתנה למענה',
    taxipro: 'אפשר למלא ולשלוח בקשה באתר בלי להמתין למענה בקו טלפוני. זמן קבלת המענה מהנהג עשוי להשתנות.',
    phone: 'תלוי בזמינות התחנה ובעומס בקו.',
    street: 'תלוי בזמינות מונית פנויה בסביבה.'
  },
  {
    criterion: 'מעקב סטטוס ופרטי נהג',
    taxipro: 'אפשר לבדוק סטטוס, פרטי נהג ומיקום במפה כשהמידע זמין.',
    phone: 'העדכונים תלויים בתחנה ובנהג.',
    street: 'לא רלוונטי לפני בחירת מונית.'
  },
  {
    criterion: 'ציון פרטי נסיעה מראש',
    taxipro: 'בטופס אפשר לציין נוסעים, מטען והערות לנהג.',
    phone: 'אפשר למסור את הפרטים בשיחה; התיעוד תלוי בתחנה.',
    street: 'אין טופס להזנת הפרטים מראש.'
  },
  {
    criterion: 'היסטוריית נסיעות וחשבון אישי',
    taxipro: 'הזמנות והיסטוריה זמינות בפרופיל הנוסע.',
    phone: 'שמירת פרטים תלויה בתחנה.',
    street: 'לא נשמרת היסטוריה באתר.'
  }
];

export const CompareTaxis: React.FC = () => {
  const { t, direction } = usePassengerI18n();

  return (
    <div className="passenger-public-page min-h-screen bg-slate-50 text-slate-900" dir={direction}>
      <SeoMeta
        title={t('השוואת אפשרויות להזמנת נסיעה | TAXIPRO')}
        description={t('השוואה בין הזמנה באתר TAXIPRO, הזמנה טלפונית לתחנה ועצירת מונית ברחוב.')}
      />

      <header className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 pt-20 pb-8 sm:px-8 sm:py-12">
          <Link to={PASSENGER_ROUTES.home} className="mb-10 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-200 hover:text-white">
            <ArrowLeft size={17} aria-hidden="true" />
            {t('חזרה לעמוד הראשי')}
          </Link>
          <p className="mb-3 text-sm font-black tracking-widest text-amber-300">{t('TAXIPRO · מידע לנוסעים')}</p>
          <h1 className="mb-5 max-w-3xl text-4xl font-black leading-tight sm:text-6xl">
            {t('למה TAXIPRO לעומת הדרך הישנה להזמין מונית?')}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
            {t('הנה השוואה בין הזמנה דרך TAXIPRO, שיחה לתחנת מוניות ועצירת מונית ברחוב. השירות והמידע בתחנות טלפוניות משתנים מתחנה לתחנה.')}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="mb-8 grid gap-4 lg:hidden">
          {comparisonRows.map(({ criterion, taxipro, phone, street }) => (
            <article key={criterion} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 className="text-lg font-black text-slate-950">{t(criterion)}</h2>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-amber-50 p-3">
                  <dt className="text-sm font-black text-amber-950">{t('הזמנה באתר TAXIPRO')}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-slate-700">{t(taxipro)}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-sm font-black text-slate-800">{t('הזמנה טלפונית לתחנה')}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-slate-700">{t(phone)}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 sm:col-span-2">
                  <dt className="text-sm font-black text-slate-800">{t('עצירת מונית ברחוב')}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-slate-700">{t(street)}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>

        <div className="hidden overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm lg:block">
          <table className="w-full min-w-[900px] border-collapse text-start text-sm sm:text-base">
            <caption className="sr-only">{t('השוואת TAXIPRO להזמנה טלפונית ולעצירת מונית ברחוב')}</caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100">
                <th scope="col" className="p-4 font-black text-slate-800 sm:p-5">{t('נושא')}</th>
                <th scope="col" className="p-4 font-black text-slate-900 sm:p-5">{t('הזמנה באתר TAXIPRO')}</th>
                <th scope="col" className="p-4 font-black text-slate-700 sm:p-5">{t('הזמנה טלפונית לתחנה')}</th>
                <th scope="col" className="p-4 font-black text-slate-700 sm:p-5">{t('עצירת מונית ברחוב')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisonRows.map(({ criterion, taxipro, phone, street }) => (
                <tr key={criterion} className="align-top">
                  <th scope="row" className="w-1/4 p-4 text-start font-extrabold text-slate-900 sm:p-5">{t(criterion)}</th>
                  <td className="p-4 leading-relaxed text-slate-700 sm:p-5">{t(taxipro)}</td>
                  <td className="p-4 leading-relaxed text-slate-600 sm:p-5">{t(phone)}</td>
                  <td className="p-4 leading-relaxed text-slate-600 sm:p-5">{t(street)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mx-auto mt-5 max-w-4xl text-sm leading-relaxed text-slate-600">
          {t('ההשוואה כללית ואינה מתארת כל תחנה או כל מקרה. האפשרויות והמחיר שיוצגו ב-TAXIPRO עשויים להשתנות בהתאם למסלול ולפרטי ההזמנה. המחיר המוצג הוא אומדן בלבד; התשלום מתבצע ישירות מול הנהג.')}
        </p>

        <section className="mt-8 flex flex-col gap-5 rounded-3xl bg-slate-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <div>
            <h2 className="mb-2 text-2xl font-black sm:text-3xl">{t('רוצים להתחיל לתכנן?')}</h2>
            <p className="text-slate-200">{t('מזינים את פרטי הנסיעה ורואים את האומדן לפני שליחת הבקשה.')}</p>
          </div>
          <Link to={PASSENGER_ROUTES.order} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 font-black text-slate-950 transition-colors hover:bg-amber-300">
            {t('להזמנת נסיעה עכשיו')} <ArrowLeft size={17} aria-hidden="true" />
          </Link>
        </section>
      </main>
      <PassengerPublicFooter />
    </div>
  );
};

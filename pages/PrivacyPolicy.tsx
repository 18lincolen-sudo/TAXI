import React from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePassengerI18n } from '../config/passengerI18n';
import { PassengerPublicFooter } from '../components/PassengerPublicFooter';

type PolicyBlock =
    | { type: 'heading'; text: string }
    | { type: 'paragraph'; text: string }
    | { type: 'list'; items: string[]; ordered?: boolean };

const policySections: { title: string; blocks: PolicyBlock[] }[] = [
    {
        title: '1. כללי ותחולה',
        blocks: [
            { type: 'paragraph', text: '1.1. מדיניות פרטיות זו (להלן: "המדיניות") מפרטת כיצד TAXIPRO-IL (להלן: "החברה" או "המערכת") אוספת, משתמשת, מעבדת, שומרת ומגינה על מידע אישי הנמסר במסגרת השימוש באתר ובמערכת TAXIPRO-IL.' },
            { type: 'paragraph', text: '1.2. המדיניות חלה על כלל המשתמשים במערכת, לרבות נוסעים המזמינים נסיעה, נוסעים רשומים בעלי פרופיל משתמש ומשתמשים העוקבים אחר הזמנה ללא הרשמה.' },
            { type: 'paragraph', text: '1.3. השימוש במערכת כפוף למדיניות זו ולהוראות הדין בישראל, ובכלל זה חוק הגנת הפרטיות, התשמ"א-1981, לרבות תיקון 13 לחוק, שנכנס לתוקף ביום 14 באוגוסט 2025, ותקנות הגנת הפרטיות הרלוונטיות.' },
            { type: 'paragraph', text: '1.4. מפעילת המערכת משתמשת במידע לצורך תפעול הפלטפורמה, העברת בקשות נסיעה לנהגים, ניהול הזמנות ומתן שירותים טכנולוגיים נלווים.' },
            { type: 'paragraph', text: '1.5. פרטי יצירת קשר:' },
            {
                type: 'list',
                items: [
                    'שם הפלטפורמה: TAXIPRO-IL',
                    'כתובת פעילות: נתניה, ישראל',
                    'טלפון: 050-7824770'
                ]
            },
            { type: 'paragraph', text: 'לצורך פניות בנושא פרטיות ניתן להשתמש בפרטי ההתקשרות המפורטים לעיל.' }
        ]
    },
    {
        title: '2. סוגי המידע הנאסף ומטרות השימוש',
        blocks: [
            { type: 'heading', text: '2.1 מידע הנמסר על ידי המשתמש' },
            { type: 'paragraph', text: 'במסגרת השימוש במערכת עשויים להיאסף הפרטים הבאים, בהתאם לפעולות שהמשתמש מבצע:' },
            {
                type: 'list',
                items: [
                    'שם מלא.',
                    'מספר טלפון.',
                    'כתובת דואר אלקטרוני, ככל שנמסרה.',
                    'כתובת איסוף וכתובת יעד.',
                    'מועד ומועדף הנסיעה.',
                    'מספר נוסעים.',
                    'פרטי מטען, כבודה או דרישות מיוחדות.',
                    'מספר טיסה, ככל שנמסר.',
                    'הערות והנחיות לנהג.',
                    'פרטי הזמנה, מספר הזמנה וסטטוס ההזמנה.',
                    'מידע נוסף שהמשתמש בוחר למסור במסגרת השימוש במערכת.'
                ]
            },
            { type: 'heading', text: '2.2 מידע הנאסף באופן אוטומטי' },
            { type: 'paragraph', text: 'במהלך השימוש במערכת עשויים להיאסף נתונים טכניים, בהתאם לאופן פעילות האתר והשירותים המשולבים בו, לרבות:' },
            {
                type: 'list',
                items: [
                    'כתובת IP.',
                    'סוג מכשיר, מערכת הפעלה ודפדפן.',
                    'נתוני גלישה ושימוש במערכת.',
                    'מועדי כניסה ושימוש.',
                    'נתונים טכניים הנדרשים לאבטחת המערכת ולזיהוי תקלות.',
                    'נתוני הזמנות והיסטוריית שימוש, ככל שנשמרים במערכת.'
                ]
            },
            { type: 'heading', text: '2.3 מטרות איסוף המידע והשימוש בו' },
            { type: 'paragraph', text: 'המידע נאסף ומשמש למטרות הבאות:' },
            {
                type: 'list',
                ordered: true,
                items: [
                    'קבלת בקשות להזמנת נסיעה והעברתן לנהגים.',
                    'הצגת פרטי הזמנה ועדכון המשתמש בדבר סטטוס הבקשה.',
                    'יצירת קשר בין הנוסע לנהג לצורך תיאום הנסיעה.',
                    'ניהול חשבונות משתמש והיסטוריית הזמנות, ככל שקיימת הרשמה.',
                    'שליחת הודעות ועדכונים תפעוליים בנוגע להזמנות.',
                    'מתן מענה לפניות משתמשים ולבקשות הנוגעות לשימוש במערכת.',
                    'אבטחת מידע, מניעת הונאות, שימוש לרעה ופעילות בלתי מורשית.',
                    'תחזוקה, שיפור ותפעול המערכת.',
                    'עמידה בדרישות הדין וטיפול בפניות של רשויות מוסמכות.'
                ]
            },
            { type: 'paragraph', text: 'החברה תפעל לצמצום איסוף המידע למידע הנדרש למטרות השימוש המפורטות במדיניות זו, בהתאם להוראות הדין.' }
        ]
    },
    {
        title: '3. העברת מידע לצדדים שלישיים',
        blocks: [
            { type: 'heading', text: '3.1 העברת מידע לנהגים' },
            { type: 'paragraph', text: 'לצורך העברת בקשת נסיעה ותיאומה, החברה עשויה להעביר לנהג הרלוונטי מידע הנדרש לצורך הטיפול בבקשה, לרבות:' },
            {
                type: 'list',
                items: [
                    'שם הנוסע.',
                    'מספר טלפון.',
                    'כתובת איסוף ויעד.',
                    'מועד הנסיעה.',
                    'מספר נוסעים.',
                    'פרטי מטען והערות מיוחדות, ככל שנמסרו.'
                ]
            },
            { type: 'paragraph', text: 'העברת המידע תיעשה בהתאם לצורך התפעולי ולמטרת תיאום הנסיעה.' },
            { type: 'heading', text: '3.2 ספקי שירות חיצוניים' },
            { type: 'paragraph', text: 'החברה עשויה להסתייע בספקי שירות חיצוניים לצורך תפעול המערכת, לרבות:' },
            {
                type: 'list',
                items: [
                    'שירותי אחסון ושרתים.',
                    'שירותי ענן.',
                    'שירותי שליחת הודעות SMS ודואר אלקטרוני.',
                    'שירותי תחזוקה ותמיכה טכנית.',
                    'שירותי אבטחת מידע.',
                    'שירותי מפות, מיקום וניתוב.',
                    'שירותים טכנולוגיים נוספים הנדרשים להפעלת המערכת.'
                ]
            },
            { type: 'paragraph', text: 'ככל שספקים כאמור מקבלים גישה למידע אישי לצורך מתן שירות לחברה, החברה תפעל להסדרת ההתקשרות עמם בהתאם לדרישות הדין, לרבות הגדרת מטרות העיבוד, הרשאות הגישה, חובות הסודיות ואמצעי אבטחת המידע הנדרשים.' },
            { type: 'heading', text: '3.3 העברת מידע מכוח דין' },
            { type: 'paragraph', text: 'החברה רשאית למסור מידע אישי כאשר הדבר נדרש או מותר על פי דין, לרבות:' },
            {
                type: 'list',
                items: [
                    'מכוח צו שיפוטי.',
                    'בעקבות דרישה חוקית של רשות מוסמכת.',
                    'לצורך בירור חשד להונאה או פעילות בלתי חוקית.',
                    'לצורך הגנה על זכויות החברה או משתמשיה במסגרת הליך משפטי.',
                    'במקרים אחרים שבהם קיימת חובה או הרשאה חוקית למסירת המידע.'
                ]
            },
            { type: 'heading', text: '3.4 העברת מידע במסגרת שינוי עסקי' },
            { type: 'paragraph', text: 'במקרה של מיזוג, רכישה, העברת פעילות או שינוי מבני בפעילות החברה, ייתכן שמידע אישי יועבר לגורם הרלוונטי, בכפוף להוראות הדין ולשמירה על זכויות המשתמשים.' },
            { type: 'heading', text: '3.5 העברת מידע מחוץ לישראל' },
            { type: 'paragraph', text: 'חלק משירותי הטכנולוגיה והאחסון שבהם עשויה החברה להשתמש עלולים לפעול מחוץ לישראל. ככל שמידע אישי יועבר או יאוחסן מחוץ לישראל, החברה תפעל בהתאם להוראות הדין הנוגעות להעברת מידע אישי מחוץ לגבולות המדינה.' }
        ]
    },
    {
        title: '4. אבטחת מידע',
        blocks: [
            { type: 'paragraph', text: '4.1. החברה תפעל לנקיטת אמצעי אבטחת מידע סבירים ומקובלים, בהתאם לאופי המידע, היקף הפעילות והדרישות הקבועות בדין.' },
            { type: 'paragraph', text: '4.2. אמצעי האבטחה עשויים לכלול, בהתאם למערכות ולתשתיות שבהן נעשה שימוש:' },
            {
                type: 'list',
                items: [
                    'הגבלת הרשאות גישה למידע.',
                    'שימוש באמצעי הגנה טכנולוגיים.',
                    'שמירה על סודיות המידע.',
                    'ניטור וזיהוי פעולות חריגות.',
                    'גיבויים ואמצעי התאוששות.',
                    'טיפול בתקלות ובאירועי אבטחת מידע.'
                ]
            },
            { type: 'paragraph', text: '4.3. החברה תפעל בהתאם לחובות החלות עליה מכוח חוק הגנת הפרטיות ותקנות הגנת הפרטיות (אבטחת מידע), התשע"ז-2017.' },
            { type: 'paragraph', text: '4.4. למרות המאמצים לנקוט אמצעי אבטחה מתאימים, אין אפשרות להבטיח הגנה מוחלטת מפני חדירה, שימוש בלתי מורשה, אובדן מידע או אירועי אבטחת מידע.' },
            { type: 'paragraph', text: '4.5. במקרה של אירוע אבטחת מידע, החברה תפעל בהתאם לחובות הדיווח והטיפול החלות עליה לפי דין.' }
        ]
    },
    {
        title: '5. שמירת מידע ומחיקתו',
        blocks: [
            { type: 'paragraph', text: '5.1. החברה תשמור מידע אישי רק למשך התקופה הנדרשת לצורך המטרות שלשמן נאסף, או למשך תקופה ארוכה יותר ככל שהדבר נדרש לצורך עמידה בהוראות הדין, בירור מחלוקות או הגנה על זכויות משפטיות.' },
            { type: 'paragraph', text: '5.2. תקופות שמירת המידע עשויות להשתנות בהתאם לסוג המידע ולמטרת השימוש בו.' },
            { type: 'paragraph', text: '5.3. ככלל, מידע הנוגע להזמנות יישמר לצורך ניהול ההזמנות, תיעוד פעילות המערכת, טיפול בפניות ועמידה בדרישות הדין.' },
            { type: 'paragraph', text: '5.4. מידע טכני ונתוני שימוש יישמרו בהתאם לצורך התפעולי, אבטחת המידע והמדיניות הפנימית של החברה.' },
            { type: 'paragraph', text: '5.5. בתום תקופת השמירה הנדרשת, החברה תפעל למחיקת המידע או לאנונימיזציה שלו, ככל שהדבר אפשרי ובהתאם להוראות הדין.' },
            { type: 'paragraph', text: '5.6. החברה עשויה לשמור מידע מסוים גם לאחר סיום השימוש במערכת, ככל שקיימת חובה חוקית או הצדקה משפטית לכך.' }
        ]
    },
    {
        title: '6. זכויות המשתמשים',
        blocks: [
            { type: 'paragraph', text: '6.1. בהתאם לחוק הגנת הפרטיות, כל אדם זכאי לזכויות המוקנות לו לפי דין ביחס למידע אישי המוחזק אודותיו.' },
            { type: 'paragraph', text: '6.2. בין היתר, משתמש רשאי:' },
            {
                type: 'list',
                items: [
                    'לבקש לעיין במידע אישי המוחזק אודותיו, בכפוף לתנאים הקבועים בחוק.',
                    'לבקש תיקון מידע שאינו נכון, שלם, ברור או מעודכן.',
                    'לבקש מחיקת מידע, ככל שקיימת זכות לכך לפי דין.',
                    'לפנות לחברה בבקשה לקבלת מידע והבהרות בנוגע לאופן השימוש במידע האישי שלו.'
                ]
            },
            { type: 'paragraph', text: '6.3. בקשות למימוש זכויות ניתן להגיש באמצעות מספר הטלפון 050-7824770.' },
            { type: 'paragraph', text: '6.4. החברה תבחן את הפניות ותטפל בהן בהתאם להוראות החוק ולמועדים הקבועים בו.' },
            { type: 'paragraph', text: '6.5. יובהר כי זכות העיון והתיקון אינה מקנה בהכרח זכות למחיקת כל מידע, והחברה רשאית לשמור מידע ככל שהדבר נדרש או מותר לפי דין.' }
        ]
    },
    {
        title: '7. מאגרי מידע וממונה הגנת פרטיות',
        blocks: [
            { type: 'paragraph', text: '7.1. החברה תפעל בהתאם להוראות חוק הגנת הפרטיות בכל הנוגע לניהול מידע אישי ומאגרי מידע.' },
            { type: 'paragraph', text: '7.2. ככל שפעילות החברה תחייב רישום מאגר מידע, הודעה לרשות להגנת הפרטיות או מינוי ממונה על הגנת הפרטיות, החברה תפעל בהתאם לחובות החלות עליה לפי דין.' },
            { type: 'paragraph', text: '7.3. החברה תבחן את חובותיה בהתאם להיקף פעילותה, סוג המידע הנאסף, מספר המשתמשים ואופי עיבוד המידע.' }
        ]
    },
    {
        title: '8. עוגיות (Cookies) וטכנולוגיות דומות',
        blocks: [
            { type: 'paragraph', text: '8.1. המערכת עשויה לעשות שימוש בעוגיות ובטכנולוגיות דומות לצורך תפעול האתר, אבטחה, שמירת העדפות משתמש ושיפור חוויית השימוש.' },
            { type: 'paragraph', text: '8.2. עוגיות עשויות לשמש, בין היתר, לצורך:' },
            {
                type: 'list',
                items: [
                    'שמירת פרטי התחברות או מצב שימוש.',
                    'שמירת העדפות משתמש.',
                    'אבטחת המערכת.',
                    'ניתוח נתוני שימוש ותעבורת האתר, ככל שמופעלים כלים כאמור.'
                ]
            },
            { type: 'paragraph', text: '8.3. המשתמש יכול לנהל או לחסום עוגיות באמצעות הגדרות הדפדפן שלו. חסימת עוגיות מסוימות עלולה לפגוע בחלק מפעולות המערכת.' },
            { type: 'paragraph', text: '8.4. ככל שייעשה שימוש בעוגיות שאינן חיוניות לתפעול השירות, החברה תפעל בהתאם להוראות הדין החלות על איסוף ושימוש במידע באמצעות טכנולוגיות אלו.' }
        ]
    },
    {
        title: '9. קטינים',
        blocks: [
            { type: 'paragraph', text: '9.1. המערכת מיועדת לשימוש בני 18 ומעלה, או לשימוש קטינים באישור הורה או אפוטרופוס ובהתאם לתקנון השימוש.' },
            { type: 'paragraph', text: '9.2. ככל שנמסר לחברה מידע אישי של קטין, החברה תפעל בהתאם להוראות הדין הנוגעות להגנה על מידע אישי של קטינים.' }
        ]
    },
    {
        title: '10. עדכונים ושינויים במדיניות',
        blocks: [
            { type: 'paragraph', text: '10.1. החברה רשאית לעדכן מדיניות פרטיות זו מעת לעת בהתאם לשינויים בפעילות המערכת, בשירותים המוצעים או בדרישות הדין.' },
            { type: 'paragraph', text: '10.2. הנוסח המעודכן יפורסם באתר או במערכת ויישא את תאריך העדכון האחרון.' },
            { type: 'paragraph', text: '10.3. במקרה של שינוי מהותי באופן איסוף המידע, השימוש בו או העברתו, החברה תפעל בהתאם לחובות היידוע וההסכמה החלות עליה לפי דין.' }
        ]
    },
    {
        title: '11. יצירת קשר',
        blocks: [
            { type: 'paragraph', text: 'בכל שאלה, בקשה או פנייה הנוגעת למדיניות הפרטיות או למידע אישי שנאסף במסגרת השימוש במערכת, ניתן ליצור קשר:' },
            {
                type: 'list',
                items: [
                    'שם הפלטפורמה: TAXIPRO-IL',
                    'טלפון: 050-7824770',
                    'כתובת פעילות: נתניה, ישראל'
                ]
            }
        ]
    }
];

export const PrivacyPolicy: React.FC = () => {
    const navigate = useNavigate();
    const { t } = usePassengerI18n();

    return (
        <div className="passenger-public-page min-h-screen bg-slate-50 px-4 py-8 sm:px-6 sm:py-12" dir="rtl">
            <div className="mx-auto max-w-4xl overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
                <header className="relative overflow-hidden bg-slate-950 px-6 py-10 text-white sm:px-10 sm:py-14">
                    <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" aria-hidden="true" />
                    <div className="absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" aria-hidden="true" />
                    <div className="relative mx-auto max-w-2xl text-center">
                        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-cyan-200">
                            <ShieldCheck size={32} aria-hidden="true" />
                        </div>
                        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">מדיניות פרטיות — TAXIPRO-IL</h1>
                        <p className="mt-4 text-base leading-7 text-slate-300 sm:text-lg">עודכן לאחרונה: 1 בדצמבר 2026</p>
                    </div>
                </header>

                <main className="space-y-7 px-5 py-7 text-start text-slate-700 sm:px-10 sm:py-10">
                    {policySections.map(({ title, blocks }) => (
                        <section key={title} className="border-b border-slate-200 pb-6 last:border-b-0">
                            <h2 className="text-xl font-black text-slate-950 sm:text-2xl">{title}</h2>
                            <div className="mt-3 space-y-3 text-sm leading-7 sm:text-base">
                                {blocks.map((block, index) => {
                                    if (block.type === 'heading') {
                                        return <h3 key={`${title}-${index}`} className="pt-2 font-extrabold text-slate-900">{block.text}</h3>;
                                    }
                                    if (block.type === 'paragraph') {
                                        return <p key={`${title}-${index}`}>{block.text}</p>;
                                    }
                                    const List = block.ordered ? 'ol' : 'ul';
                                    return (
                                        <List
                                            key={`${title}-${index}`}
                                            className={`${block.ordered ? 'list-decimal' : 'list-disc'} space-y-2 pe-6`}
                                        >
                                            {block.items.map(item => <li key={item}>{item}</li>)}
                                        </List>
                                    );
                                })}
                            </div>
                        </section>
                    ))}

                    <section className="rounded-2xl border border-cyan-200 bg-cyan-50 p-5 sm:p-6">
                        <h2 className="text-lg font-black text-slate-950">הבהרה חשובה</h2>
                        <p className="mt-2 text-sm leading-7 sm:text-base">
                            TAXIPRO-IL היא פלטפורמה דיגיטלית להעברת מידע ובקשות נסיעה בין נוסעים לנהגים. המידע האישי נאסף ומשמש לצורך תפעול המערכת, ניהול הזמנות ותיאום בין המשתמשים, בהתאם למדיניות זו ולהוראות הדין.
                        </p>
                        <p className="mt-3 text-sm leading-7 sm:text-base">
                            החברה אינה מתחייבת לשירותי הסעה או לביצוע נסיעה, ואינה אחראית להתקשרות שבין הנוסע לנהג, בכפוף לחובותיה החוקיות בכל הנוגע לשמירה על מידע אישי ולהגנת הפרטיות.
                        </p>
                    </section>

                    <footer className="flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm font-semibold text-slate-500">TAXIPRO-IL · נתניה, ישראל · 050-7824770</p>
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
            <PassengerPublicFooter />
        </div>
    );
};

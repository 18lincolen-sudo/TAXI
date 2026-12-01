import React from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PASSENGER_ROUTES } from '../config/routes';
import { PassengerPublicFooter } from '../components/PassengerPublicFooter';

type TermsBlock =
    | { type: 'paragraph'; text: string }
    | { type: 'list'; items: string[] };

const termsSections: { title: string; blocks: TermsBlock[] }[] = [
    {
        title: '1. כללי והגדרות',
        blocks: [
            { type: 'paragraph', text: '1.1. פלטפורמת TAXIPRO-IL (להלן: "המערכת" או "הפלטפורמה") היא מערכת דיגיטלית המיועדת לקשר בין נוסעים המעוניינים להזמין נסיעה לבין נהגי מוניות וספקי שירותי הסעה.' },
            { type: 'paragraph', text: '1.2. השימוש במערכת כפוף לתנאי תקנון זה. עצם הכניסה למערכת, השימוש בה או שליחת בקשת נסיעה מהווים הסכמה לתנאי התקנון.' },
            { type: 'paragraph', text: '1.3. מהות השירות – פלטפורמת מידע ותיווך בלבד:' },
            { type: 'paragraph', text: 'TAXIPRO-IL משמשת כפלטפורמה טכנולוגית להעברת מידע ובקשות נסיעה בין נוסעים לבין נהגים. המערכת מאפשרת, בין היתר, הזנת פרטי נסיעה, העברת בקשות לנהגים, הצגת מידע על הזמנות ומעקב אחר סטטוס הבקשה.' },
            { type: 'paragraph', text: 'TAXIPRO-IL אינה חברת מוניות, אינה מפעילת שירותי הסעה, אינה מעסיקה את הנהגים, אינה בעלת כלי הרכב ואינה צד להסכם הנסיעה שבין הנוסע לנהג.' },
            { type: 'paragraph', text: '1.4. התקשרות לביצוע נסיעה, ככל שתיווצר, נעשית ישירות בין הנוסע לבין הנהג, והאחריות לביצוע ההסעה חלה על הנהג ו/או מפעיל שירות ההסעה, בהתאם לדין.' },
            { type: 'paragraph', text: '1.5. השימוש במערכת מיועד לבני 18 ומעלה. קטינים רשאים להשתמש בשירות באמצעות הורה או אפוטרופוס ובאחריותו.' }
        ]
    },
    {
        title: '2. הזמנת נסיעה ושימוש במערכת',
        blocks: [
            { type: 'paragraph', text: '2.1. המערכת מאפשרת לנוסע להזין פרטי נסיעה ולשלוח בקשת נסיעה לנהגים הרשומים או המחוברים למערכת.' },
            { type: 'paragraph', text: '2.2. שליחת בקשת נסיעה אינה מהווה אישור להזמנה, אינה מבטיחה קבלת הצעה מנהג ואינה מהווה התחייבות מצד TAXIPRO-IL לכך שהנסיעה תבוצע.' },
            { type: 'paragraph', text: '2.3. אישור, דחייה, קבלה, שינוי או ביטול של בקשת נסיעה נעשים בהתאם להתנהלות הנהג ולזמינותו. TAXIPRO-IL אינה מתחייבת כי נהג כלשהו יקבל את הבקשה או יגיע למקום האיסוף.' },
            { type: 'paragraph', text: '2.4. הנוסע אחראי למסור פרטים נכונים ומדויקים, לרבות כתובת איסוף, יעד, מועד הנסיעה, מספר נוסעים וכל מידע אחר הנדרש לצורך הבקשה.' },
            { type: 'paragraph', text: '2.5. TAXIPRO-IL אינה אחראית לטעויות בפרטים שהוזנו על ידי הנוסע או הנהג, או לאי-הבנות הנובעות ממידע שגוי, חלקי או לא מעודכן.' }
        ]
    },
    {
        title: '3. מחירים ותשלומים',
        blocks: [
            { type: 'paragraph', text: '3.1. ככל שמוצג במערכת מחיר משוער או הצעת מחיר, מדובר במידע בלבד, אשר אינו מהווה התחייבות מצד TAXIPRO-IL למחיר הנסיעה.' },
            { type: 'paragraph', text: '3.2. המחיר הסופי, תנאי התשלום וכל חיוב בגין הנסיעה נקבעים ישירות בין הנוסע לנהג.' },
            { type: 'paragraph', text: '3.3. TAXIPRO-IL אינה צד לעסקת התשלום בין הנוסע לנהג, אינה אחראית לגביית התשלום עבור הנסיעה ואינה אחראית למחלוקות כספיות בין הצדדים.' },
            { type: 'paragraph', text: '3.4. כל מחלוקת הנוגעת למחיר, לאופן התשלום, לתוספות, להמתנה או לחיוב בגין נסיעה תתברר ישירות בין הנוסע לבין הנהג.' }
        ]
    },
    {
        title: '4. אחריות הנהגים והנסיעה',
        blocks: [
            { type: 'paragraph', text: '4.1. הנהג הוא האחראי הבלעדי לביצוע הנסיעה בפועל, לרבות עמידה בדרישות הדין, החזקת רישיונות והיתרים נדרשים, ביטוחים מתאימים, תקינות הרכב והתנהלותו מול הנוסע.' },
            { type: 'paragraph', text: '4.2. TAXIPRO-IL אינה אחראית לזהות הנהג מעבר למידע שנמסר או הוצג במסגרת המערכת, לכשירותו המקצועית, להתנהלותו, לרישיונותיו, למצב רכבו או להתאמתו לנסיעה.' },
            { type: 'paragraph', text: '4.3. TAXIPRO-IL לא תישא באחריות לאיחור, אי-הגעה, ביטול נסיעה, שינוי מסלול, התנהגות הנהג, תאונה, פגיעה גופנית, אובדן רכוש, נזק למטען או לכל אירוע אחר הקשור במישרין או בעקיפין לנסיעה עצמה, בכפוף להוראות הדין שאינן ניתנות להתניה.' },
            { type: 'paragraph', text: '4.4. כל טענה או דרישה הנוגעת לביצוע הנסיעה תופנה לגורם שביצע או התחייב לבצע את שירות ההסעה.' }
        ]
    },
    {
        title: '5. הגבלת אחריות TAXIPRO-IL',
        blocks: [
            { type: 'paragraph', text: '5.1. המשתמש מאשר כי TAXIPRO-IL מספקת שירות טכנולוגי להעברת מידע ובקשות בלבד, ואינה מתחייבת לתוצאה כלשהי הנובעת מהשימוש במערכת.' },
            { type: 'paragraph', text: '5.2. TAXIPRO-IL אינה מתחייבת:' },
            {
                type: 'list',
                items: [
                    'למציאת נהג או לקבלת הצעת נסיעה.',
                    'לאישור הזמנה או לביצוע נסיעה.',
                    'לזמינות נהגים בכל אזור או בכל שעה.',
                    'להגעת נהג במועד המבוקש.',
                    'לדיוק מלא של אומדני מחיר, זמני הגעה או מידע המתקבל מצדדים שלישיים.',
                    'לזמינות רציפה ולפעילות נטולת תקלות של המערכת.',
                    'למניעת ביטולים, שינויים או תקלות שמקורם בנהגים, במשתמשים או בגורמים חיצוניים.'
                ]
            },
            { type: 'paragraph', text: '5.3. המשתמש מבין כי השימוש במערכת נעשה באחריותו, וכי TAXIPRO-IL אינה ערבה להתקשרות בין הנוסע לנהג או לקיום התחייבויות של מי מהצדדים.' },
            { type: 'paragraph', text: '5.4. בכפוף להוראות הדין, TAXIPRO-IL לא תישא באחריות לנזקים עקיפים, הפסדי הכנסה, אובדן רווח, עוגמת נפש, הפסד זמן או נזק תוצאתי שנגרמו כתוצאה מהשימוש במערכת או מהתקשרות בין הנוסע לנהג.' },
            { type: 'paragraph', text: '5.5. אין בתקנון זה כדי לגרוע מאחריות כלשהי המוטלת על TAXIPRO-IL מכוח הוראות דין שלא ניתן להתנות עליהן.' }
        ]
    },
    {
        title: '6. טיפול בפניות ובמקרים של נזק',
        blocks: [
            { type: 'paragraph', text: '6.1. TAXIPRO-IL אינה מתחייבת לטפל, לברר, לפצות או לשאת באחריות בגין מחלוקות, טענות או נזקים הנוגעים לנסיעות שבוצעו או שלא בוצעו באמצעות המערכת.' },
            { type: 'paragraph', text: '6.2. במקרה שבו משתמש טוען שנגרם לו נזק הקשור לשימוש במערכת או לנסיעה שהוזמנה באמצעותה, עליו להפנות את טענותיו לגורם האחראי לנזק.' },
            { type: 'paragraph', text: '6.3. ככל שהמשתמש יציג ראיות מספקות לנזק נטען, וככל שמידע רלוונטי מצוי ברשות TAXIPRO-IL, החברה תהיה רשאית למסור מידע רלוונטי המצוי ברשותה, בכפוף להוראות הדין, לדיני הגנת הפרטיות ולכל צו או דרישה חוקית של רשות מוסמכת.' },
            { type: 'paragraph', text: '6.4. מסירת מידע כאמור אינה מהווה הודאה באחריות, התחייבות לפיצוי, נטילת אחריות לנזק או התחייבות לפעול בשם המשתמש מול הנהג או צד שלישי.' },
            { type: 'paragraph', text: '6.5. TAXIPRO-IL אינה מתחייבת למסור מידע שאינו מצוי ברשותה, שאינו ניתן לאיתור או שאין לה סמכות חוקית למסור.' }
        ]
    },
    {
        title: '7. ביטולים ושינויים',
        blocks: [
            { type: 'paragraph', text: '7.1. ביטול או שינוי של בקשת נסיעה, ככל שהאפשרות קיימת במערכת, אינם מטילים על TAXIPRO-IL אחריות כלשהי לביצוע הביטול או לתוצאותיו מול הנהג.' },
            { type: 'paragraph', text: '7.2. תנאי ביטול, דמי המתנה, חיובים בגין ביטול או כל הסדר אחר הקשור לנסיעה נקבעים בין הנוסע לנהג, בכפוף לדין.' }
        ]
    },
    {
        title: '8. זמינות ותקלות טכניות',
        blocks: [
            { type: 'paragraph', text: '8.1. TAXIPRO-IL רשאית לבצע עבודות תחזוקה, עדכונים, שינויים ושדרוגים במערכת בכל עת.' },
            { type: 'paragraph', text: '8.2. החברה אינה מתחייבת שהמערכת תפעל ללא הפרעות, תקלות, השבתות או שיבושים.' },
            { type: 'paragraph', text: '8.3. החברה לא תהיה אחראית לנזק שנגרם עקב תקלה ברשת האינטרנט, ברשתות תקשורת, בשירותי צד שלישי, במערכות מיקום, בשירותי מפות או במערכות שאינן בשליטתה, בכפוף לדין.' }
        ]
    },
    {
        title: '9. שימוש אסור במערכת',
        blocks: [
            { type: 'paragraph', text: '9.1. חל איסור לעשות שימוש במערכת למטרות בלתי חוקיות או בניגוד לתקנון זה.' },
            { type: 'paragraph', text: '9.2. בין היתר, נאסר על המשתמש:' },
            {
                type: 'list',
                items: [
                    'למסור פרטים כוזבים או להתחזות לאדם אחר.',
                    'לשלוח בקשות נסיעה פיקטיביות או מטרידות.',
                    'לנסות לגשת למידע של משתמשים אחרים ללא הרשאה.',
                    'לשבש את פעילות המערכת או לפגוע באבטחתה.',
                    'לבצע איסוף מידע אוטומטי ללא אישור.',
                    'להשתמש במערכת לצורך הונאה, הטעיה או פגיעה באחרים.'
                ]
            },
            { type: 'paragraph', text: '9.3. TAXIPRO-IL רשאית להגביל או לחסום שימוש במערכת במקרה של הפרת התקנון, שימוש לרעה או חשש לפגיעה במערכת או במשתמשיה, בכפוף לדין.' }
        ]
    },
    {
        title: '10. פרטיות ומידע אישי',
        blocks: [
            { type: 'paragraph', text: '10.1. במסגרת השימוש במערכת עשויים להיאסף פרטים אישיים, פרטי התקשרות, כתובות, נתוני הזמנות ונתונים טכניים הנדרשים להפעלת השירות.' },
            { type: 'paragraph', text: '10.2. המידע עשוי לשמש לצורך העברת בקשות נסיעה לנהגים, הצגת פרטי הזמנה, מתן שירות, אבטחת המערכת ועמידה בדרישות הדין.' },
            { type: 'paragraph', text: '10.3. השימוש במידע האישי, שמירתו והעברתו לצדדים שלישיים כפופים למדיניות הפרטיות של TAXIPRO-IL ולהוראות הדין החל.' },
            { type: 'paragraph', text: '10.4. המשתמש מאשר כי מידע הנדרש לצורך תיאום הנסיעה עשוי להיות מועבר לנהג הרלוונטי.' }
        ]
    },
    {
        title: '11. קניין רוחני',
        blocks: [
            { type: 'paragraph', text: '11.1. כל זכויות הקניין הרוחני במערכת, לרבות התוכנה, העיצוב, הממשק, סימני המסחר, התכנים והמידע, שייכות ל-TAXIPRO-IL או לבעלי הזכויות הרלוונטיים.' },
            { type: 'paragraph', text: '11.2. אין להעתיק, לשכפל, להפיץ, לשנות או לעשות שימוש מסחרי בתכני המערכת ללא אישור מראש ובכתב.' }
        ]
    },
    {
        title: '12. שינויים בתקנון',
        blocks: [
            { type: 'paragraph', text: '12.1. TAXIPRO-IL רשאית לעדכן תקנון זה מעת לעת.' },
            { type: 'paragraph', text: '12.2. הנוסח המעודכן יפורסם במערכת ויחול ממועד פרסומו, בכפוף להוראות הדין.' },
            { type: 'paragraph', text: '12.3. המשך השימוש במערכת לאחר פרסום עדכון מהווה הסכמה לתנאים המעודכנים, ככל שהדבר מותר על פי דין.' }
        ]
    },
    {
        title: '13. דין וסמכות שיפוט',
        blocks: [
            { type: 'paragraph', text: '13.1. על תקנון זה יחולו דיני מדינת ישראל.' },
            { type: 'paragraph', text: '13.2. סמכות השיפוט בכל מחלוקת הנוגעת לתקנון זה תהיה נתונה לבתי המשפט המוסמכים בישראל, בהתאם להוראות הדין.' }
        ]
    },
    {
        title: '14. יצירת קשר',
        blocks: [
            { type: 'paragraph', text: 'לשאלות, פניות או בקשות הנוגעות לשימוש במערכת:' },
            { type: 'paragraph', text: 'שם הפלטפורמה: TAXIPRO-IL\nטלפון: 050-7824770\nמיקום: נתניה, ישראל' }
        ]
    }
];

export const TermsOfUse: React.FC = () => {
    const navigate = useNavigate();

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
                        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">תקנון שימוש באפליקציית TAXIPRO-IL</h1>
                        <p className="mt-4 text-base leading-7 text-slate-300 sm:text-lg">עודכן לאחרונה: 1 בדצמבר 2026</p>
                    </div>
                </header>

                <main className="space-y-7 px-5 py-7 text-start text-slate-700 sm:px-10 sm:py-10">
                    {termsSections.map(({ title, blocks }) => (
                        <section key={title} className="border-b border-slate-200 pb-6 last:border-b-0">
                            <h2 className="text-xl font-black text-slate-950 sm:text-2xl">{title}</h2>
                            <div className="mt-3 space-y-3 text-sm leading-7 sm:text-base">
                                {blocks.map((block, index) => block.type === 'paragraph' ? (
                                    <p key={`${title}-${index}`} className="whitespace-pre-line">{block.text}</p>
                                ) : (
                                    <ul key={`${title}-${index}`} className="list-disc space-y-2 pe-6">
                                        {block.items.map(item => <li key={item}>{item}</li>)}
                                    </ul>
                                ))}
                            </div>
                        </section>
                    ))}

                    <section className="rounded-2xl border border-cyan-200 bg-cyan-50 p-5 sm:p-6">
                        <h2 className="flex items-center gap-2 text-lg font-black text-slate-950">
                            <AlertTriangle size={20} aria-hidden="true" />
                            הבהרה מסכמת
                        </h2>
                        <p className="mt-2 text-sm leading-7 sm:text-base">
                            TAXIPRO-IL היא פלטפורמה דיגיטלית להעברת מידע ובקשות נסיעה בלבד. החברה אינה מפעילת מוניות או חברת הסעות, אינה מתחייבת למציאת נהג, לאישור הזמנה או לביצוע נסיעה, ואינה נושאת באחריות להתקשרות שבין הנוסע לנהג, למעט חובות שאינן ניתנות להתניה על פי דין.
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
                                חזרה
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate(PASSENGER_ROUTES.home)}
                                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 font-bold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
                            >
                                לדף הבית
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

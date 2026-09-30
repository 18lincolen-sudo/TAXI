import React from 'react';
import { SeoMeta } from '../components/SeoMeta';
import { ArrowLeft, Check, Minus, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const Comparison: React.FC = () => {
    const navigate = useNavigate();

    const competitors = [
        {
            name: 'יישומונים קלאסיים (Gett / Yango)',
            price: 'מבוסס מונה + דמי הזמנה + הפקעות עומס',
            transparency: 'בינונית (המחיר הסופי נקבע בסוף)',
            driverBase: 'נהגים מורשים',
            bidding: false,
            focus: 'מהירות במרכז הארץ'
        },
        {
            name: 'קבוצות ווטסאפ וטלגרם',
            price: 'משתנה / מכרז לא רשמי',
            transparency: 'נמוכה',
            driverBase: 'מגוון (לעיתים ללא פיקוח)',
            bidding: true,
            focus: 'נסיעות בין-עירוניות'
        },
        {
            name: 'תחנות מוניות מקומיות',
            price: 'מחירון קבוע מראש / מונה',
            transparency: 'גבוהה, אך זמינות מוגבלת',
            driverBase: 'נהגי התחנה בלבד',
            bidding: false,
            focus: 'שירות מקומי / שכונתי'
        },
        {
            name: 'TAXIPRO',
            price: 'שקוף: מחיר בסיס מובטח או מונה, לבחירתך',
            transparency: 'גבוהה מאוד (No Surprises)',
            driverBase: 'מורשים ומפוקחים בלבד',
            bidding: true, // "Bidding" via tips
            focus: 'שילוב מנצח של זמינות ארצית ושקיפות מוחלטת',
            highlight: true
        }
    ];

    return (
        <div className="bg-slate-50 min-h-screen pt-12 pb-24 px-4 font-sans" dir="rtl">
            <SeoMeta
                title="השוואת תחנות מוניות ואפליקציות בישראל 2026 | TAXIPRO"
                description="איך בוחרים מונית ב-2026? השוואה מקצועית ואובייקטיבית בין גט, יאנגו, תחנות מוניות לחוויית הנסיעה ב-TAXIPRO. מחירים, זמינות, ושקיפות."
                canonicalUrl="https://taxi-pro-il.netlify.app/comparison"
                schemaData={{
                    "@type": "Article",
                    "headline": "השוואת תחנות מוניות בישראל 2026",
                    "datePublished": "2026-01-01T08:00:00+08:00",
                    "author": {
                        "@type": "Organization",
                        "name": "TAXIPRO Research"
                    }
                }}
            />

            <div className="max-w-5xl mx-auto space-y-12">
                <div className="text-center space-y-4">
                    <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-sm font-bold">2026 Edition</span>
                    <h1 className="text-3xl md:text-5xl font-black text-slate-800 leading-tight">
                        השוואת אפליקציות ותחנות מוניות בישראל <br />
                        <span className="text-amber-500">לשנת 2026</span>
                    </h1>
                    <p className="text-slate-500 max-w-2xl mx-auto font-medium leading-relaxed">
                        שוק ההיסעים הישראלי עובר מהפכה טכנולוגית. החל מאפליקציות ענק בינלאומיות, דרך תחנות מסורתיות ועד בוטים בוואטסאפ – איך תבחרו את הפתרון המדויק עבורכם?
                    </p>
                </div>

                {/* The Comparison Table */}
                <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-x-auto text-sm sm:text-base">
                    <table className="w-full text-right border-collapse min-w-[700px]">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="p-4 font-bold text-slate-700 w-1/4">פלטפורמה</th>
                                <th className="p-4 font-bold text-slate-700">מודל תמחור</th>
                                <th className="p-4 font-bold text-slate-700">שקיפות מחיר</th>
                                <th className="p-4 font-bold text-slate-700">פרופיל נהגים</th>
                                <th className="p-4 font-bold text-slate-700 text-center">העדפת נסיעה (טיפ מראש)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {competitors.map((comp, index) => (
                                <tr key={index} className={`hover:bg-slate-50 transition-colors ${comp.highlight ? 'bg-amber-50/30' : ''}`}>
                                    <td className="p-4 font-bold text-slate-800">
                                        {comp.name} 
                                        {comp.highlight && <span className="mr-2 inline-block bg-amber-400 text-slate-900 text-xs px-2 py-0.5 rounded-full">מערכת מובילה</span>}
                                    </td>
                                    <td className="p-4 text-slate-600">{comp.price}</td>
                                    <td className="p-4 text-slate-600">{comp.transparency}</td>
                                    <td className="p-4 text-slate-600">{comp.driverBase}</td>
                                    <td className="p-4 text-center text-slate-600 font-medium">
                                        {comp.bidding ? (
                                            <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-100 text-emerald-600">
                                                <Check size={18} />
                                            </div>
                                        ) : (
                                            <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-400">
                                                <Minus size={18} />
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Additional Text for SEO & E-E-A-T */}
                <div className="bg-white p-8 rounded-[2rem] shadow-sm border border-slate-100 space-y-6">
                    <h2 className="text-2xl font-black text-slate-800">איך TAXIPRO משנה את חוקי המשחק השנה?</h2>
                    
                    <div className="grid md:grid-cols-2 gap-8 text-slate-600 font-medium leading-relaxed">
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-2">שליטה לנוסע (תמחור גמיש)</h3>
                            <p>
                                רוב האפליקציות (Gett, Yango) קובעות את זמני ההמתנה עבורך על בסיס זמינות רוחבית באותו הרגע, עם אלגוריתמים סגורים.
                                TAXIPRO לעומתן, מאפשרת לכם להוסיף בתחילת ההזמנה 'תמריץ אישי' (טיפ). בימי גשם או שעות עומס בקרית שדה התעופה (נתב"ג), הטכנולוגיה שלנו מאפשרת לנוסעים למשוך אליהם נהגים מהר יותר, דבר ההופך את השוק להוגן ומאוזן (Win-win).
                            </p>
                        </div>
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-2">מחיר שקוף - בלי לקנות חתול בשק</h3>
                            <p>
                                אנחנו שמים סוף למקרים בהם המונית מגיעה אבל הנוסע שומע: "אה, על המזוודה זה עוד כסף" או "זה מחיר אחר כי יש פקק". במערכת שלנו הכל גלוי: אם בחרתם מחיר פיקס (קבוע), זה בדיוק המחיר בצירוף האלמנטים שהוספו באפליקציה. 
                            </p>
                        </div>
                    </div>
                </div>

                <div className="text-center sticky bottom-6 w-full pointer-events-none z-50">
                    <button onClick={() => navigate(-1)} className="pointer-events-auto bg-slate-900/90 backdrop-blur-md hover:bg-slate-900 text-white px-6 py-3 rounded-full shadow-lg border border-slate-800 font-bold text-sm flex items-center gap-2 mx-auto transition">
                        <ArrowLeft size={16} /> עמודים נוספים
                    </button>
                </div>
            </div>
        </div>
    );
};

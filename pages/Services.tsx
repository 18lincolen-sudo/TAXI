
import React from 'react';
import { Car, Package, Briefcase, Plane, ArrowLeft, CheckCircle2, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PASSENGER_ROUTES } from '../config/routes';

export const Services: React.FC = () => {
    const navigate = useNavigate();

    const services = [
        {
            title: 'מוניות ספיישל',
            desc: 'שירות המוניות הקלאסי והאמין שלנו. זמינות מיידית, מחיר לפי מונה או מחירון משרד התחבורה, ונהגים מקצועיים שמכירים כל פינה בעיר.',
            icon: Car,
            color: 'blue',
            features: ['זמינות 24/7', 'איסוף מהיר', 'עד 4 נוסעים']
        },
        {
            title: 'משלוחים וחבילות',
            desc: 'צריכים להעביר חבילה דחופה? מסמך חשוב? אנחנו כאן בשבילכם. שירות שליחויות אקספרס מעכשיו לעכשיו בטוח ואמין.',
            icon: Package,
            color: 'yellow',
            features: ['מסירה אישית', 'ביטוח תכולה', 'מעקב משלוח']
        },
        {
            title: 'הסעות לנתב"ג',
            desc: 'מתחילים את החופשה בראש שקט. הזמינו מונית לנתב"ג מראש ותהנו ממחיר קבוע, עמידה בלוחות זמנים ורכבים מרווחים למזוודות.',
            icon: Plane,
            color: 'indigo',
            features: ['מחיר פיקס', 'המתנה בנחיתה', 'רכבי סטיישן/וואן']
        },
        {
            title: 'לקוחות עסקיים',
            desc: 'פתרונות תחבורה מתקדמים לחברות וארגונים. הסדרי אשראי, חשבונית חודשית מרוכזת, ושירות VIP לאורחים ומנהלים.',
            icon: Briefcase,
            color: 'slate',
            features: ['חשבונית מרכזת', 'קדימות בהזמנה', 'רכבי מנהלים']
        }
    ];

    return (
        <div className="min-h-screen bg-slate-50 font-sans" dir="rtl">

            {/* Header */}
            <div className="bg-white pb-12 pt-16 px-4 text-center shadow-sm relative overflow-hidden">
                <div className="absolute top-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-yellow-500"></div>
                <h1 className="text-4xl font-black text-slate-900 mb-4">השירותים שלנו</h1>
                <p className="text-slate-500 max-w-xl mx-auto text-lg">
                    יותר מסתם מונית. אנחנו מספקים מעטפת תחבורה מלאה המותאמת לצרכים המשתנים של הלקוחות הפרטיים והעסקיים שלנו.
                </p>
            </div>

            {/* Services Grid */}
            <div className="container mx-auto px-4 py-12">
                <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
                    {services.map((service, index) => (
                        <div key={index} className="bg-white rounded-[2rem] p-8 shadow-xl shadow-slate-200/50 border border-slate-100 hover:shadow-2xl hover:scale-[1.01] transition duration-300 group">
                            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 transition-colors duration-300 ${service.color === 'blue' ? 'bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white' :
                                    service.color === 'yellow' ? 'bg-yellow-50 text-yellow-600 group-hover:bg-yellow-500 group-hover:text-white' :
                                        service.color === 'indigo' ? 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white' :
                                            'bg-slate-100 text-slate-700 group-hover:bg-slate-800 group-hover:text-white'
                                }`}>
                                <service.icon size={32} />
                            </div>

                            <h3 className="text-2xl font-bold text-slate-900 mb-3">{service.title}</h3>
                            <p className="text-slate-500 leading-relaxed mb-6">
                                {service.desc}
                            </p>

                            <div className="space-y-2">
                                {service.features.map((feature, idx) => (
                                    <div key={idx} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                                        <CheckCircle2 size={16} className={`shrink-0 ${service.color === 'blue' ? 'text-blue-500' :
                                                service.color === 'yellow' ? 'text-yellow-500' :
                                                    service.color === 'indigo' ? 'text-indigo-500' :
                                                        'text-slate-500'
                                            }`} />
                                        {feature}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* CTA */}
            <div className="bg-slate-900 text-white py-16 text-center px-4 mt-8">
                <Star className="w-12 h-12 text-yellow-400 mx-auto mb-6 animate-pulse" />
                <h2 className="text-3xl font-black mb-4">מוכנים לצאת לדרך?</h2>
                <p className="text-slate-400 mb-8 max-w-lg mx-auto">
                    הצטרפו לאלפי הלקוחות שכבר נהנים מחווית נסיעה אחרת. בטוחה יותר, נעימה יותר ומשתלמת יותר.
                </p>
                <button
                    onClick={() => navigate(PASSENGER_ROUTES.orderLegacy)}
                    className="px-10 py-4 bg-yellow-400 text-slate-900 rounded-full font-black text-lg hover:bg-yellow-300 transition shadow-lg shadow-yellow-400/25"
                >
                    הזמן מונית עכשיו
                </button>
            </div>

            <div className="flex justify-center py-8">
                <button onClick={() => navigate(-1)} className="text-slate-400 hover:text-slate-600 font-medium flex items-center gap-2 transition">
                    <ArrowLeft size={16} /> חזרה אחורה
                </button>
            </div>
        </div>
    );
};

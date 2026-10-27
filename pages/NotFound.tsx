import React from 'react';
import { Link } from 'react-router-dom';
import { Home, AlertTriangle } from 'lucide-react';
import { usePassengerI18n } from '../config/passengerI18n';

export const NotFound: React.FC = () => {
    const { t, direction } = usePassengerI18n();
    return (
        <div className="passenger-public-page min-h-screen bg-slate-50 flex items-center justify-center p-4" dir={direction}>
            <div className="bg-white rounded-[2rem] shadow-xl p-12 w-full max-w-md text-center">
                <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertTriangle className="w-10 h-10 text-amber-600" />
                </div>
                <h1 className="text-4xl font-black text-slate-900 mb-3">{t('עמוד לא נמצא')}</h1>
                <p className="text-slate-500 mb-8 text-lg">{t('העמוד שחיפשת אינו קיים או שהוסר.')}</p>
                <Link
                    to="/"
                    className="inline-flex items-center gap-3 bg-slate-900 text-white px-8 py-4 rounded-2xl font-bold hover:bg-slate-800 transition shadow-lg"
                >
                    <Home size={20} />
                    {t('חזרה לדף הבית')}
                </Link>
            </div>
        </div>
    );
};

export default NotFound;
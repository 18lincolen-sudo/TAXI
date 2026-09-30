import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calendar, ExternalLink, Loader } from 'lucide-react';
import { getTaxiNews } from '../services/passengerApi';
import { NewsArticle } from '../types';

export const BlogPage: React.FC = () => {
    const [news, setNews] = useState<NewsArticle[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetchNews = async () => {
            try {
                const res = await getTaxiNews();
                if (res.ok && res.data) {
                    setNews(res.data);
                } else {
                    setError(res.error || 'שגיאה בטעינת החדשות');
                }
            } catch (e) {
                console.error("Failed to fetch news", e);
                setError('לא ניתן לטעון חדשות כרגע');
            } finally {
                setLoading(false);
            }
        };
        fetchNews();
    }, []);

    return (
        <div className="min-h-screen bg-[#050505] font-sans" dir="rtl">
            {/* Header */}
            <header className="sticky top-0 z-50 bg-black/80 backdrop-blur-2xl border-b border-yellow-500/10">
                <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
                    <Link to="/" className="flex items-center gap-2 text-yellow-400 hover:text-yellow-300 transition-colors">
                        <ArrowLeft size={20} />
                        <span className="font-bold">חזרה לדף הבית</span>
                    </Link>
                    <h1 className="text-2xl font-black text-white">
                        בלוג <span className="text-yellow-400">Taxi Pro</span>
                    </h1>
                </div>
            </header>

            {/* Hero */}
            <section className="relative py-20 overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-b from-yellow-500/5 to-transparent"></div>
                <div className="max-w-7xl mx-auto px-6 relative z-10 text-center">
                    <h2 className="text-4xl md:text-6xl font-black text-white mb-6">
                        חדשות <span className="text-yellow-400">תעשיית המוניות</span>
                    </h2>
                    <p className="text-gray-400 text-lg max-w-2xl mx-auto">
                        עדכונים בזמן אמת מהארץ והעולם על מחירים, רגולציה, טכנולוגיה ומגמות בתחום התחבורה הציבורית
                    </p>
                </div>
            </section>

            {/* News Grid */}
            <section className="max-w-7xl mx-auto px-6 pb-20">
                {loading && (
                    <div className="flex flex-col items-center justify-center py-20">
                        <Loader className="w-12 h-12 text-yellow-400 animate-spin mb-4" />
                        <p className="text-gray-400">טוען כתבות...</p>
                    </div>
                )}

                {error && (
                    <div className="text-center py-20">
                        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-8 max-w-md mx-auto">
                            <p className="text-red-400 font-bold">{error}</p>
                            <button
                                onClick={() => window.location.reload()}
                                className="mt-4 px-6 py-2 bg-yellow-400 text-black rounded-lg font-bold hover:bg-yellow-300 transition-colors"
                            >
                                נסה שוב
                            </button>
                        </div>
                    </div>
                )}

                {!loading && !error && news.length === 0 && (
                    <div className="text-center py-20 text-gray-500">
                        אין כתבות זמינות כרגע
                    </div>
                )}

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {news.map((article) => (
                        <article key={article.id} className="group">
                            <a
                                href={article.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block bg-[#111] border border-white/5 rounded-3xl overflow-hidden hover:border-yellow-400/30 transition-all duration-300 hover:-translate-y-2"
                            >
                                {/* Image */}
                                <div className="relative h-56 overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent z-10"></div>
                                    <img
                                        src={article.image}
                                        alt={article.title}
                                        className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700"
                                    />
                                    {/* Source Badge */}
                                    <div className="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-bold text-white flex items-center gap-2 border border-white/10">
                                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                                        {article.source}
                                    </div>
                                </div>

                                {/* Content */}
                                <div className="p-6">
                                    <div className="flex items-center gap-2 text-yellow-400 text-sm mb-3">
                                        <Calendar size={14} />
                                        <span>{article.date}</span>
                                    </div>
                                    <h3 className="text-xl font-bold text-white mb-3 group-hover:text-yellow-400 transition-colors leading-tight">
                                        {article.title}
                                    </h3>
                                    <div className="flex items-center gap-2 text-gray-500 text-sm group-hover:text-yellow-400 transition-colors">
                                        <span>קרא עוד</span>
                                        <ExternalLink size={14} className="transform group-hover:translate-x-1 transition-transform" />
                                    </div>
                                </div>
                            </a>
                        </article>
                    ))}
                </div>
            </section>
        </div>
    );
};

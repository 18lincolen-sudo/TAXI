import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, User, Shield, MapPin, Clock, Phone, ChevronLeft, Star, ArrowLeft, Zap, Info, Play, Volume2, Menu, X } from 'lucide-react';
import { StationPromoModal } from '../components/StationPromoModal';
import { WelcomePopup } from '../components/WelcomePopup';
import { HeroSection, LandingCalculator, TrustSignals, FloatingCTA, ExitIntentPopup } from '../components/landing';
import { CheckCircle2 } from 'lucide-react';
import { getTaxiNews } from '../services/passengerApi';

export const LandingPage: React.FC = () => {
  const [isStationModalOpen, setIsStationModalOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const navigate = useNavigate();

  const mode = import.meta.env.MODE;
  const showAdmin = mode === 'admin' || mode === 'development' || mode === 'production';
  const showDriver = mode === 'driver' || mode === 'development' || mode === 'production';

  const isAdmin = !!localStorage.getItem('taxi_auth_token');

  const handleStationManagement = () => {
    if (isAdmin) {
      navigate('/admin');
    } else {
      setIsStationModalOpen(true);
    }
  };

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setScrollY(window.scrollY);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-amber-400 selection:text-slate-900 overflow-x-hidden" dir="rtl">
      <HeroSection />
      <LandingCalculator />
      <TrustSignals />
      <FloatingCTA />
      <ExitIntentPopup />

      <WelcomePopup />
      {/* Simplified Premium Overlay */}
      <div className="fixed inset-0 pointer-events-none z-50">
        <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-yellow-500/10 to-transparent rounded-bl-[100px]"></div>
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-gradient-to-tr from-yellow-500/10 to-transparent rounded-tr-[100px]"></div>
      </div>

      {/* Navbar */}
      <nav className={`fixed top-0 w-full z-[60] transition-all duration-500 ${scrollY > 50 ? 'bg-black/80 backdrop-blur-2xl py-3 border-b border-yellow-500/10' : 'bg-transparent py-6'}`}>
        <div className="max-w-7xl mx-auto px-4 md:px-6 flex justify-between items-center">
          <div className="flex items-center gap-3 md:gap-4 group">
            <div className="relative w-10 h-10 md:w-12 md:h-12 flex items-center justify-center">
              <div className="absolute inset-0 bg-yellow-400 rotate-45 rounded-xl blur-md opacity-20 group-hover:opacity-40 transition-opacity"></div>
              <div className="relative w-8 h-8 md:w-10 md:h-10 bg-gradient-to-br from-yellow-400 via-amber-500 to-yellow-600 rounded-xl flex items-center justify-center text-black font-black text-lg md:text-xl shadow-[0_0_20px_rgba(250,204,21,0.3)]">
                TX
              </div>
            </div>
            <span className="font-bold text-xl md:text-2xl tracking-tighter text-white">
              TAXI<span className="text-yellow-400">PRO</span>
            </span>
          </div>

          <div className="hidden md:flex gap-10 text-sm font-bold text-gray-300">
            <a href="#about" className="hover:text-yellow-400 transition-colors">אודות</a>
            <a href="#services" className="hover:text-yellow-400 transition-colors">שירותים</a>
            <Link to="/blog" className="hover:text-yellow-400 transition-colors">בלוג וחדשות</Link>
            {showDriver && <Link to="/driver/login" className="hover:text-yellow-400 transition-colors">פורטל נהגים</Link>}
          </div>

          <div className="flex items-center gap-3">
            {showAdmin && (
              <button
                onClick={handleStationManagement}
                className="group relative px-4 md:px-6 py-2 md:py-2.5 overflow-hidden rounded-full transition-all duration-300"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-yellow-400 to-amber-600 opacity-90 group-hover:scale-110 transition-transform"></div>
                <span className="relative z-10 text-black font-black text-[10px] md:text-xs uppercase tracking-wider flex items-center gap-2">
                  <Shield size={14} className="md:w-4 md:h-4" />
                  <span className="hidden sm:inline">ניהול תחנה</span>
                  <span className="sm:hidden">ניהול</span>
                </span>
              </button>
            )}

            {/* Mobile Menu Button */}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="md:hidden relative z-50 p-2 text-white hover:text-yellow-400 transition-colors"
              aria-label="Toggle Menu"
            >
              {isMenuOpen ? <X size={28} /> : <Menu size={28} />}
            </button>
          </div>
        </div>

        {/* Mobile menu overlay */}
        <div className={`fixed inset-0 bg-black/95 backdrop-blur-2xl z-40 transition-all duration-500 ease-in-out md:hidden ${isMenuOpen ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-full pointer-events-none'}`}>
          <div className="flex flex-col items-center justify-center h-full gap-8 text-2xl font-black">
            <a href="#about" onClick={() => setIsMenuOpen(false)} className="text-white hover:text-yellow-400 transition-colors underline-offset-8 hover:underline">אודות</a>
            <a href="#services" onClick={() => setIsMenuOpen(false)} className="text-white hover:text-yellow-400 transition-colors underline-offset-8 hover:underline">שירותים</a>
            <Link to="/blog" onClick={() => setIsMenuOpen(false)} className="text-white hover:text-yellow-400 transition-colors underline-offset-8 hover:underline">בלוג וחדשות</Link>
            {showDriver && <Link to="/driver/login" onClick={() => setIsMenuOpen(false)} className="text-white hover:text-yellow-400 transition-colors underline-offset-8 hover:underline">פורטל נהגים</Link>}
            {showAdmin && (
              <button
                onClick={() => { setIsMenuOpen(false); handleStationManagement(); }}
                className="mt-4 px-8 py-3 bg-yellow-400 text-black rounded-full text-lg shadow-[0_0_20px_rgba(250,204,21,0.3)] hover:scale-105 transition-transform"
              >
                ניהול תחנה
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Cinematic Hero Section */}
      <header className="relative h-screen flex items-center justify-center overflow-hidden">
        {/* Cinematic Video Background */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <div className="absolute inset-0 bg-black/60 z-10 bg-gradient-to-b from-black/20 via-transparent to-[#050505]"></div>

          <div className="absolute inset-0 w-full h-full pointer-events-none opacity-60">
            <video
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              poster="https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&q=80&w=2070"
              className="w-full h-full object-cover"
            >
              <source src="https://assets.mixkit.co/videos/preview/mixkit-driving-in-a-city-at-night-4286-large.mp4" type="video/mp4" />
            </video>
          </div>
        </div>

        {/* HUD Elements Overlay - Simplified */}
        <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90vw] h-[70vh] border border-white/10 rounded-[4rem]"></div>
        </div>

        <div className="relative z-30 max-w-7xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-3 px-5 py-2 rounded-full border border-yellow-400/30 bg-black/40 backdrop-blur-xl text-yellow-400 text-xs font-bold mb-8 animate-in fade-in slide-in-from-top-10 duration-1000">
            <Zap size={14} className="animate-pulse" />
            חווית נסיעה ברמה אחרת
          </div>

          <h1 className="text-6xl md:text-8xl lg:text-9xl font-black mb-6 leading-[0.9] tracking-tight text-white animate-in fade-in slide-in-from-bottom-20 duration-1000">
            יוקרה <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-amber-200 to-yellow-600">ללא</span> <br />
            גבולות.
          </h1>

          <p className="text-xl md:text-2xl text-gray-200 mb-12 max-w-2xl mx-auto font-light leading-relaxed animate-in fade-in slide-in-from-bottom-20 duration-1000 delay-200 drop-shadow-lg">
            הדור הבא של התחבורה החכמה. שילוב מושלם בין טכנולוגיית AI, נוחות מקסימלית ושירות VIP.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 md:gap-6 w-full max-w-lg mx-auto px-4 md:px-0 animate-in fade-in zoom-in duration-1000 delay-500">
            <Link
              to={mode === 'passenger' ? "/order" : "/order-taxi"}
              className="flex-1 group relative h-14 md:h-16 rounded-2xl overflow-hidden transition-all duration-300 active:scale-95 shadow-[0_0_50px_rgba(250,204,21,0.2)]"
            >
              <div className="absolute inset-0 bg-yellow-400 transition-colors group-hover:bg-yellow-300"></div>
              <div className="relative h-full flex items-center justify-center gap-3 text-black font-black text-lg md:text-xl">
                <MapPin size={20} className="md:w-6 md:h-6 group-hover:animate-bounce" />
                הזמן מונית
              </div>
            </Link>

            {showDriver && (
              <Link
                to="/driver/portal"
                className="flex-1 group relative h-14 md:h-16 rounded-2xl overflow-hidden border border-white/30 backdrop-blur-xl transition-all duration-300 hover:border-yellow-400/50 hover:bg-white/10"
              >
                <div className="relative h-full flex items-center justify-center gap-3 text-white font-black text-lg md:text-xl">
                  <Car size={20} className="md:w-6 md:h-6" />
                  כניסת נהגים
                </div>
              </Link>
            )}
          </div>
        </div>

        {/* Scroll Indicator */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-40 animate-bounce cursor-pointer flex flex-col items-center gap-2">
          <span className="text-[10px] text-gray-400 uppercase tracking-widest">גלה עוד</span>
          <div className="w-px h-12 bg-gradient-to-b from-yellow-400 to-transparent"></div>
        </div>
      </header>

      {/* Main Content Area - White/Airy */}
      <div className="relative z-20 bg-white">
        {/* Floating Stat HUD */}
        {/* Floating Stat HUD - Fixed Spacing */}
        <section className="max-w-7xl mx-auto px-6 py-20 relative z-30">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <StatCard icon={Clock} value="דקה 4.2" label="זמן איסוף ממוצע" />
            <StatCard icon={Shield} value="100%" label="נהגים מאומתים" />
            <StatCard icon={Star} value="4.96" label="דירוג שירות" />
          </div>
        </section>

        {/* SEO & Detailed Services Section */}
        <section id="about" className="py-20 bg-gradient-to-b from-transparent to-[#0a0a0a]">
          <div className="max-w-7xl mx-auto px-6 text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-black text-white mb-6">למה לבחור ב-<span className="text-yellow-400">Taxi Pro</span>?</h2>
            <p className="text-gray-400 max-w-2xl mx-auto text-lg leading-relaxed">
              אנו מציעים חווית נסיעה ברמה אחרת. בין אם זו נסיעה עסקית, מונית לנתב"ג או שליחות דחופה - המערכת החכמה שלנו מבטיחה דיוק, נוחות ושקט נפשי.
            </p>
          </div>

          <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-3 gap-8 text-right">
            <div className="bg-white/5 p-8 rounded-3xl border border-white/5 hover:border-yellow-400/30 transition-all hover:-translate-y-2 duration-300">
              <div className="w-14 h-14 bg-yellow-400/10 rounded-2xl flex items-center justify-center text-yellow-400 mb-6">
                <MapPin size={28} />
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">הזמנת מונית לנתב"ג</h3>
              <p className="text-gray-400 leading-relaxed">נסיעה בראש שקט. מעקב טיסות בזמן אמת, איסוף משער הנחיתה, ואפשרות למונית גדולה (Van) למשפחות ומזוודות.</p>
            </div>

            <div className="bg-white/5 p-8 rounded-3xl border border-white/5 hover:border-yellow-400/30 transition-all hover:-translate-y-2 duration-300">
              <div className="w-14 h-14 bg-yellow-400/10 rounded-2xl flex items-center justify-center text-yellow-400 mb-6">
                <Star size={28} />
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">נסיעות VIP עסקיות</h3>
              <p className="text-gray-400 leading-relaxed">צי רכבי יוקרה (מרצדס, אודי) לאנשי עסקים. חשבונית מרוכזת לחברות, נהגים ייצוגיים ודיסקרטיות מלאה.</p>
            </div>

            <div className="bg-white/5 p-8 rounded-3xl border border-white/5 hover:border-yellow-400/30 transition-all hover:-translate-y-2 duration-300">
              <div className="w-14 h-14 bg-yellow-400/10 rounded-2xl flex items-center justify-center text-yellow-400 mb-6">
                <Clock size={28} />
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">מונית זולה בתל אביב?</h3>
              <p className="text-gray-400 leading-relaxed">אצלנו תקבלו את התמורה הטובה ביותר למחיר. שירות 24/7, מחירים הוגנים ושקיפות מלאה. אל תתפשרו על האיכות.</p>
            </div>
          </div>
        </section>

        {/* Feature Experience: Inside the Luxury */}
        <section className="py-32 relative">
          <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-2 gap-24 items-center">
            <div className="relative group">
              <div className="absolute -inset-4 bg-yellow-400/20 rounded-[2rem] blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
              <img
                src="https://github.com/msellpower/xtream/blob/main/taxi.png?raw=true?auto=format&fit=crop&q=80&w=2070"
                alt="Luxury Interior"
                className="relative rounded-[2rem] shadow-2xl border border-white/10 group-hover:scale-[1.02] transition-transform duration-700"
              />
              {/* Interior HUD Overlays */}
              <div className="absolute top-8 right-8 bg-black/60 backdrop-blur-xl p-4 border border-yellow-400/30 rounded-2xl flex items-center gap-3 animate-pulse">
                <Volume2 className="text-yellow-400" size={20} />
                <div className="space-y-1 text-right">
                  <div className="w-16 h-1 bg-yellow-400/20 rounded-full overflow-hidden">
                    <div className="w-2/3 h-full bg-yellow-400"></div>
                  </div>
                  <p className="text-[10px] text-gray-400 font-bold">שמע היקפי</p>
                </div>
              </div>
            </div>

            <div className="space-y-8 text-right">
              <div className="space-y-4">
                <h2 className="text-4xl md:text-6xl font-black text-white leading-tight">
                  חווית נוסע <br />
                  <span className="text-yellow-400">ברמה עולמית</span>
                </h2>
                <div className="w-20 h-1 bg-yellow-400 mr-auto md:mr-0"></div>
              </div>
              <p className="text-gray-400 text-lg leading-relaxed font-light">
                הצי שלנו הוא לא רק אמצעי תחבורה - הוא המרחב האישי הנייד שלך. כל רכב מותאם לנוחות מקסימלית, שקט ופרודוקטיביות, עם בקרת אקלים, סאונד פרימיום ונהגים מקצועיים שנבחרו בקפידה.
              </p>
              <div className="grid grid-cols-2 gap-6 pt-4">
                <HighlightItem title="שקט מופתי" desc="בידוד רעשים אקוסטי כפול." />
                <HighlightItem title="אקלים חכם" desc="מערכת מיזוג AI מתקדמת." />
                <HighlightItem title="ניקיון מקסימלי" desc="סינון אוויר HEPA ברכבים." />
                <HighlightItem title="קישוריות מלאה" desc="אינטרנט אלחוטי מהיר Wi-Fi 6." />
              </div>
            </div>
          </div>
        </section>

        {/* Testimonials Section */}
        <section className="py-20 bg-black/50">
          <div className="max-w-7xl mx-auto px-6">
            <h2 className="text-3xl md:text-5xl font-black text-center text-white mb-16">
              לקוחות <span className="text-yellow-400">מספרים</span>
            </h2>

            <div className="grid md:grid-cols-3 gap-8">
              {[
                { name: "דניאלה כהן", role: "מנהלת פרויקטים", text: "השירות הכי טוב שהשתמשתי בו. הנהג הגיע בדיוק בזמן, הרכב היה נקי ומפואר, והנסיעה עברה בנעימים. מומלץ בחום!" },
                { name: "רון לוי", role: "איש עסקים", text: "משתמש ב-Taxi Pro קבוע לנסיעות לנתב\"ג. השקט הנפשי שבידיעה שהמונית תחכה לי הוא שווה הכל. אפליקציה מעולה." },
                { name: "שרה יצחק", role: "מעצבת פנים", text: "חווית משתמש מדהימה. הזמנתי מונית לאורחים מחו\"ל והם התלהבו מאוד מהרמה הגבוהה והשירות האדיב." }
              ].map((review, i) => (
                <div key={i} className="bg-[#111] p-8 rounded-3xl border border-white/5 relative">
                  <div className="absolute top-8 left-8 text-yellow-400 opacity-20">
                    <Star size={40} fill="currentColor" />
                  </div>
                  <div className="flex gap-1 text-yellow-400 mb-4">
                    {[...Array(5)].map((_, j) => <Star key={j} size={16} fill="currentColor" />)}
                  </div>
                  <p className="text-gray-300 mb-6 leading-relaxed relative z-10">"{review.text}"</p>
                  <div>
                    <h4 className="text-white font-bold">{review.name}</h4>
                    <span className="text-xs text-gray-500">{review.role}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Blog / Tech News Section */}
        <NewsSection />

        {/* Business Section (Station Management) */}
        {showAdmin && (
          <section className="py-32 bg-gradient-to-b from-transparent to-[#0a0a0a]">
            <div className="max-w-7xl mx-auto px-6">
              <div
                onClick={() => setIsStationModalOpen(true)}
                className="relative group cursor-pointer bg-slate-900 border border-white/5 rounded-[3rem] p-12 md:p-20 overflow-hidden text-center"
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(250,204,21,0.05),transparent)] group-hover:scale-150 transition-transform duration-[3s]"></div>
                <div className="relative z-10 flex flex-col items-center gap-8">
                  <div className="w-20 h-20 bg-yellow-400/10 border border-yellow-400/20 rounded-3xl flex items-center justify-center text-yellow-400 group-hover:scale-110 group-hover:rotate-12 transition-all duration-500 shadow-inner">
                    <Shield size={40} />
                  </div>
                  <div className="space-y-4 max-w-3xl">
                    <h3 className="text-4xl md:text-5xl font-black text-white">שדרג את תחנת המוניות שלך</h3>
                    <p className="text-xl text-gray-400 font-light">עבור למודל SaaS מתקדם. מקסם רווחים עם שיבוץ אוטומטי, ניהול צי חכם ודוחות כספיים בזמן אמת.</p>
                  </div>
                  <button className="px-10 py-4 bg-white text-black font-black text-lg rounded-2xl hover:bg-yellow-400 transition-colors shadow-2xl flex items-center gap-3">
                    <Star size={20} className="fill-current" />
                    הצטרף כשותף עסקי
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Footer */}
        <footer className="py-12 md:py-20 border-t border-white/5">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-12 md:gap-16">
            <div className="md:col-span-2 space-y-6 md:space-y-8 text-center md:text-right">
              <div className="flex items-center justify-center md:justify-start gap-3">
                <div className="w-10 h-10 bg-yellow-400 rounded-lg flex items-center justify-center text-black font-bold text-xl">TX</div>
                <span className="text-2xl font-black text-white italic">Taxi Pro</span>
              </div>
              <p className="max-w-sm mx-auto md:mx-0 text-gray-500 leading-relaxed font-light text-sm md:text-base">
                הסטנדרט החדש בתחבורה ציבורית חכמה. מונע על ידי טכנולוגיה מתקדמת ומחויבות למצוינות ויוקרה.
              </p>
            </div>
            <div className="space-y-4 md:space-y-6 text-center md:text-right">
              <h4 className="text-yellow-400 font-black text-xs md:text-sm tracking-wider uppercase">קישורים</h4>
              <ul className="space-y-3 md:space-y-4 text-gray-400 font-medium text-sm">
                <li><Link to="/about" className="hover:text-white transition">אודות החברה</Link></li>
                {showDriver && <li><Link to="/driver/login" className="hover:text-white transition">פורטל נהגים</Link></li>}
                <li><Link to="/privacy-policy" className="hover:text-white transition">אבטחה ופרטיות</Link></li>
              </ul>
            </div>
            <div className="space-y-4 md:space-y-6 text-center md:text-right">
              <h4 className="text-yellow-400 font-black text-xs md:text-sm tracking-wider uppercase">צור קשר</h4>
              <ul className="space-y-3 md:space-y-4 text-gray-400 font-medium text-sm select-none">
                <li className="flex items-center gap-3 justify-center md:justify-start">24/7 מוקד: *9999</li>
                <li className="flex items-center gap-3 justify-center md:justify-start">מטה: תל אביב, מרכז הדיגיטל</li>
              </ul>
            </div>
          </div>
          <div className="max-w-7xl mx-auto px-6 mt-12 md:mt-20 pt-10 border-t border-white/5 text-center text-[10px] text-gray-600 font-mono tracking-[0.2em] uppercase">
            &copy; 2027 TAXI_PRO_GLOBAL_NET // כל הזכויות שמורות
          </div>
        </footer>
      </div>

      <StationPromoModal isOpen={isStationModalOpen} onClose={() => setIsStationModalOpen(false)} />

      {/* Hero-specific styles for the custom animations */}
      <style>{`
        @keyframes scan {
          0% { top: 0; opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { top: 100%; opacity: 0; }
        }
        @keyframes slow-pan {
          0% { transform: scale(1.1); }
          50% { transform: scale(1.15); }
          100% { transform: scale(1.1); }
        }
        .animate-scan { animation: scan 4s linear infinite; }
        .animate-slow-pan { animation: slow-pan 30s ease-in-out infinite; }
      `}</style>
    </div>
  );
};

// Helper Components
const StatCard: React.FC<{ icon: React.ElementType, value: string, label: string }> = ({ icon: Icon, value, label }) => (
  <div className="group bg-black/40 backdrop-blur-2xl p-8 rounded-[2rem] border border-white/5 hover:border-yellow-400/30 transition-all duration-500 text-center">
    <div className="mx-auto w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center text-yellow-400 mb-6 group-hover:scale-110 transition-transform">
      <Icon size={24} />
    </div>
    <div className="text-3xl font-black text-white mb-2">{value}</div>
    <div className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">{label}</div>
  </div>
);

const HighlightItem: React.FC<{ title: string, desc: string }> = ({ title, desc }) => (
  <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
    <h4 className="text-yellow-400 font-black text-xs uppercase tracking-widest mb-1">{title}</h4>
    <p className="text-[10px] text-gray-500 font-medium">{desc}</p>
  </div>
);

const NewsSection: React.FC = () => {
  const [news, setNews] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const fetchNews = async () => {
      try {
        const res = await getTaxiNews();
        if (res.ok && res.data) {
          setNews(res.data);
        }
      } catch (e) {
        console.error("Failed to fetch news", e);
      } finally {
        setLoading(false);
      }
    };
    fetchNews();
  }, []);

  if (loading) {
    return (
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="w-48 h-10 bg-white/5 rounded-full mb-12 animate-pulse" />
          <div className="grid md:grid-cols-3 gap-8">
            {[1, 2, 3].map(i => (
              <div key={i} className="animate-pulse">
                <div className="h-64 bg-white/5 rounded-2xl mb-4" />
                <div className="h-4 w-24 bg-white/5 rounded mb-2" />
                <div className="h-6 bg-white/5 rounded w-full" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // Use fallback news if API returned nothing
  const displayNews = news.length > 0 ? news : [
    { id: 1, title: "מחירי הדלק צפויים לרדת בתחילת החודש הבא", link: "#", date: "מערכת TAXIPRO", source: "חדשות הרכב", image: "https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&q=80&w=1000" },
    { id: 2, title: "מחאת נהגי המוניות: דורשים סבסוד לרכב חשמלי", link: "#", date: "מערכת TAXIPRO", source: "כלכליסט", image: "https://images.unsplash.com/photo-1620803930874-9f4e2f84b360?auto=format&fit=crop&q=80&w=1000" },
    { id: 3, title: "מהפכה בכבישים: נתיבים חדשים לתחבורה ציבורית", link: "#", date: "מערכת TAXIPRO", source: "וואלה! רכב", image: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&q=80&w=1000" }
  ];

  return (
    <section className="py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex justify-between items-end mb-12">
          <h2 className="text-3xl md:text-5xl font-black text-white text-right">
            חדשות <span className="text-yellow-400">התחבורה</span>
          </h2>
          <Link to="/blog-page" className="hidden md:flex items-center gap-2 text-yellow-400 font-bold hover:gap-3 transition-all">
            לכל הכתבות <ArrowLeft size={20} />
          </Link>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {displayNews.slice(0, 3).map((article, i) => (
            <a key={i} href={article.link} target="_blank" rel="noopener noreferrer" className="group cursor-pointer block">
              <div className="relative h-64 rounded-2xl overflow-hidden mb-4 border border-white/5 bg-slate-900">
                <div className="absolute inset-0 bg-black/40 group-hover:bg-black/0 transition-colors z-10"></div>
                {/* Badge for Source */}
                <div className="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-[10px] items-center gap-1 text-white flex border border-white/10">
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-500 animate-pulse"></span>
                  {article.source}
                </div>
                {article.image && <img src={article.image} alt={article.title} className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700 opacity-80" />}
              </div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-yellow-400 text-[10px] font-black uppercase tracking-widest">{article.date}</span>
                <ArrowLeft size={16} className="text-yellow-400 -translate-x-2 opacity-0 group-hover:opacity-100 group-hover:translate-x-0 transition-all font-bold" />
              </div>
              <h3 className="text-xl font-bold text-white mt-1 group-hover:text-yellow-400 transition-colors leading-tight font-sans">{article.title}</h3>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
};


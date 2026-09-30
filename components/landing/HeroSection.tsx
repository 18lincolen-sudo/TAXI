import React from 'react';
import './Landing.css';

export const HeroSection: React.FC = () => {
    return (
        <section className="hero-compact">
            <div className="landing-container">
                <h1 className="animate-in fade-in slide-in-from-bottom-10 duration-700 text-slate-900">
                    המחיר שאתה רואה פה,<br />
                    <span className="text-[var(--primary-yellow)] drop-shadow-sm">זה המחיר שתשלם. מובטח.</span>
                </h1>
                <p className="animate-in fade-in slide-in-from-bottom-10 duration-700 delay-200 text-slate-600">
                    בלי מונה שקופץ. בלי תוספות בגלל פקקים. <br />
                    מחיר קבוע מנקודה לנקודה. נסיעה שבונה אמון.
                </p>
            </div>
        </section>
    );
};

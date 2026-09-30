import React, { ReactNode, useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, Settings, LogOut, Car, UserPlus, Menu, X, ChevronLeft, BarChart3 } from 'lucide-react';
import { logoutAdmin } from '../services/adminApi';

interface AdminLayoutProps {
  children: ReactNode;
  onLogout: () => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children, onLogout }) => {
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const handleLogoutClick = async () => {
    await logoutAdmin();
    onLogout();
    navigate('/login');
  };

  const NavItem = ({ to, icon: Icon, label }: { to: string, icon: React.ElementType, label: string }) => (
    <NavLink
      to={to}
      onClick={() => setIsMobileMenuOpen(false)}
      className={({ isActive }) =>
        `flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-semibold text-sm ${isActive
          ? 'bg-amber-50 text-amber-800 border border-amber-200/80 shadow-xs'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
        }`
      }
    >
      <Icon size={19} />
      {!isCollapsed && <span>{label}</span>}
    </NavLink>
  );

  const SidebarContent = ({ mobile = false }: { mobile?: boolean }) => (
    <>
      <div className="p-5 border-b border-slate-200">
        <Link
          to="/admin"
          className="flex items-center gap-3"
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <div className="w-10 h-10 bg-amber-500 rounded-xl flex items-center justify-center text-slate-950 font-bold text-base shadow-sm">
            TX
          </div>
          {(!isCollapsed || mobile) && (
            <div>
              <span className="font-bold text-lg text-slate-900 block leading-tight">TaxiPro</span>
              <span className="text-xs text-slate-500 font-medium">מרכזיית מוניות</span>
            </div>
          )}
        </Link>
      </div>

      <nav className="flex-1 px-3 py-6 space-y-1.5 overflow-y-auto">
        <NavItem to="/admin" icon={LayoutDashboard} label="לוח בקרה" />
        <NavItem to="/analytics" icon={BarChart3} label="אנליטיקה וגרפים" />
        <NavItem to="/marketing" icon={BarChart3} label="שיווק" />
        <NavItem to="/publish" icon={BarChart3} label="פרסום (📣)" />
        <NavItem to="/settings" icon={Settings} label="הגדרות" />
        <NavItem to="/manual-add-driver" icon={UserPlus} label="הוספת נהג" />
      </nav>

      <div className="p-4 border-t border-slate-200">
        <button
          onClick={handleLogoutClick}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-red-600 hover:bg-red-50 transition-all font-semibold text-sm"
        >
          <LogOut size={18} />
          {(!isCollapsed || mobile) && <span>התנתק</span>}
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen admin-shell bg-slate-50" dir="rtl">
      {/* Desktop Sidebar */}
      <aside className={`
        ${isCollapsed ? 'w-20' : 'w-64'} 
        admin-sidebar border-l border-slate-200 bg-white
        hidden md:flex flex-col 
        sticky top-0 h-screen
        transition-all duration-300
      `}>
        <SidebarContent />

        {/* Collapse Toggle */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="absolute -left-3 top-20 w-6 h-6 bg-white border border-slate-200 shadow-sm rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-all"
        >
          <ChevronLeft size={14} className={`transition-transform ${isCollapsed ? 'rotate-180' : ''}`} />
        </button>
      </aside>

      {/* Mobile Header */}
      <div className="md:hidden fixed top-0 w-full z-50 safe-top">
        <div className="bg-white/95 backdrop-blur-xl border-b border-slate-200 flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-amber-400 to-amber-500 rounded-lg flex items-center justify-center text-slate-900 font-black text-sm shadow-md">
              TX
            </div>
            <span className="font-black text-lg text-slate-900">TaxiPro</span>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <Menu size={24} />
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/10 backdrop-blur-sm animate-fade-in"
            onClick={() => setIsMobileMenuOpen(false)}
          />

          {/* Drawer */}
          <aside className="absolute top-0 right-0 w-[86vw] max-w-[320px] h-full admin-sidebar border-l shadow-2xl flex flex-col animate-slide-down">
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute top-4 left-4 p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
            >
              <X size={20} />
            </button>
            <SidebarContent mobile />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto min-h-screen pt-16 md:pt-0 safe-bottom">
        <div className="container-responsive py-6 md:py-8">
          {children}
        </div>
      </main>
    </div>
  );
};

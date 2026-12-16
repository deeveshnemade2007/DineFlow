import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  CalendarClock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DineFlowLogo } from './DineFlowLogo';

export function Navbar() {
  const { user, theme, toggleTheme, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (path: string) =>
    location.pathname === path || (path !== '/' && location.pathname.startsWith(path));

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  return (
    <header className="sticky top-0 z-50 border-b border-[#A78BFA]/15 bg-[#0F172A]/85 backdrop-blur-xl">
      <div className="flex w-full items-center justify-between px-4 py-3 sm:px-6">
        {/* DineFlow Brand on Far Left */}
        <Link to="/" className="flex items-center gap-3 shrink-0">
          <DineFlowLogo customLogoUrl={user?.restaurant?.logoUrl} />
        </Link>

        <nav className="hidden md:flex items-center gap-1.5 rounded-full border border-[#A78BFA]/15 bg-[#0B0F14]/70 px-2 py-1.5">
          <Link
            to="/"
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              location.pathname === '/'
                ? 'bg-[#7C3AED] text-white shadow-md shadow-[#7C3AED]/30'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Ecosystem
          </Link>
          {(user?.roleName === 'OWNER' || user?.roleName === 'MANAGER') && (
            <Link
              to="/dashboard"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                isActive('/dashboard')
                  ? 'bg-[#7C3AED] text-white shadow-md shadow-[#7C3AED]/30'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Command Center
            </Link>
          )}
          {(user?.roleName === 'OWNER' || user?.roleName === 'MANAGER' || user?.roleName === 'CHEF') && (
            <Link
              to="/kitchen"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                isActive('/kitchen')
                  ? 'bg-[#22D3EE] text-[#0F172A] font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ChefHat className="h-3.5 w-3.5" />
              Kitchen KDS
            </Link>
          )}
          {(user?.roleName === 'OWNER' || user?.roleName === 'MANAGER' || user?.roleName === 'WAITER') && (
            <Link
              to="/waiter"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                isActive('/waiter')
                  ? 'bg-[#A78BFA] text-[#0F172A] font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Waiter Desk
            </Link>
          )}
          {user?.roleName === 'SUPER_ADMIN' && (
            <Link
              to="/admin"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                isActive('/admin')
                  ? 'bg-[#22D3EE] text-[#0F172A] font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              SaaS Admin
            </Link>
          )}
          <Link
            to="/reserve"
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              isActive('/reserve')
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Reservations
          </Link>
        </nav>

        {/* Actions + Theme Toggle on Far Right */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden sm:block text-right">
                <div className="text-xs font-semibold text-white">{user.name}</div>
                <div className="text-[10px] font-mono-num uppercase text-[#22D3EE]">
                  {user.roleName}
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/scan"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3 py-2 text-xs font-medium text-[#22D3EE] hover:bg-[#22D3EE]/20 transition"
              >
                <QrCode className="h-3.5 w-3.5" />
                Enter Table QR
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#7C3AED]/25 hover:opacity-95 transition"
              >
                Launch Console
              </Link>
            </div>
          )}

          <button
            onClick={toggleTheme}
            title="Toggle Dark / Light Mode"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#A78BFA]/20 bg-[#131C2E]/80 text-[#EDE9FE] hover:border-[#22D3EE]/50 transition cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-[#22D3EE]" /> : <Moon className="h-4 w-4 text-[#7C3AED]" />}
          </button>
        </div>
      </div>
    </header>
  );
}

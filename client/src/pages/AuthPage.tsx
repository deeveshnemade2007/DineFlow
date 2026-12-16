import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth, type UserInfo } from '../context/AuthContext';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'setup' | 'superadmin'>('login');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setAuthSession } = useAuth();
  const navigate = useNavigate();

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Setup Restaurant form
  const [restaurantName, setRestaurantName] = useState('');
  const [slug, setSlug] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [taxRate, setTaxRate] = useState(5);
  const [serviceChargeRate, setServiceChargeRate] = useState(5);
  const [initialTables, setInitialTables] = useState(6);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const redirectByRole = (role: UserInfo['roleName']) => {
    if (role === 'CHEF') navigate('/kitchen');
    else if (role === 'WAITER') navigate('/waiter');
    else if (role === 'SUPER_ADMIN') navigate('/admin');
    else navigate('/dashboard');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserInfo; token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthSession(res.user, res.token);
      redirectByRole(res.user.roleName);
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserInfo; token: string }>('/auth/setup-restaurant', {
        method: 'POST',
        body: JSON.stringify({
          restaurantName,
          slug: slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
          currencySymbol,
          taxRate: Number(taxRate),
          serviceChargeRate: Number(serviceChargeRate),
          initialTables: Number(initialTables),
          ownerName,
          ownerEmail,
          ownerPassword,
        }),
      });
      setAuthSession(res.user, res.token);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Restaurant setup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserInfo; token: string }>('/auth/super-admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ name: ownerName, email: ownerEmail, password: ownerPassword }),
      });
      setAuthSession(res.user, res.token);
      navigate('/admin');
    } catch (err: any) {
      setError(err.message || 'Bootstrap failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] grid-backdrop flex items-center justify-center px-4 py-12">
      <div className="bento-card w-full max-w-xl rounded-3xl p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap gap-2 rounded-2xl bg-[#0B0F14]/80 p-1.5 border border-[#A78BFA]/15">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'login' ? 'bg-[#7C3AED] text-white' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Staff / Owner Login
          </button>
          <button
            type="button"
            onClick={() => { setMode('setup'); setError(null); }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'setup' ? 'bg-[#22D3EE] text-[#0F172A]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Create Restaurant
          </button>
          <button
            type="button"
            onClick={() => { setMode('superadmin'); setError(null); }}
            className={`inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'superadmin' ? 'bg-[#A78BFA] text-[#0F172A]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            SaaS Admin
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Welcome back to DineFlow</h2>
              <p className="text-xs text-[#94A3B8]">
                Sign in with your Owner, Manager, Chef, Waiter, or Super Admin credentials.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#EDE9FE]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@yourrestaurant.com"
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-3 text-sm text-white outline-none focus:border-[#22D3EE]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#EDE9FE]">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-3 text-sm text-white outline-none focus:border-[#22D3EE]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#7C3AED]/25 hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
            >
              {busy ? 'Authenticating...' : 'Sign In to Workspace'}
            </button>
          </form>
        )}

        {mode === 'setup' && (
          <form onSubmit={handleSetup} className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#22D3EE]" />
              <div>
                <h2 className="font-display text-xl font-bold text-white">Initialize Your Restaurant</h2>
                <p className="text-xs text-[#94A3B8]">
                  Creates your isolated tenant, 5 Kitchen Stations, Menu Categories, and signed Table QRs.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Restaurant Name</label>
                <input
                  required
                  value={restaurantName}
                  onChange={(e) => {
                    setRestaurantName(e.target.value);
                    if (!slug) setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
                  }}
                  placeholder="Nebula Bistro"
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">URL Slug</label>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="nebula-bistro"
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm font-mono-num text-white outline-none focus:border-[#22D3EE]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Currency Symbol</label>
                <input
                  value={currencySymbol}
                  maxLength={5}
                  placeholder="₹"
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Tax/GST %</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-sm font-mono-num text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Service %</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={serviceChargeRate}
                  onChange={(e) => setServiceChargeRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-sm font-mono-num text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Start Tables</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={initialTables}
                  onChange={(e) => setInitialTables(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-sm font-mono-num text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Owner Name</label>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Owner Email</label>
                <input
                  type="email"
                  required
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@nebula.io"
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#EDE9FE]">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Min 6 chars"
                  className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#7C3AED]/25 hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
            >
              {busy ? 'Creating Restaurant Ecosystem...' : 'Launch DineFlow Restaurant'}
            </button>
          </form>
        )}

        {mode === 'superadmin' && (
          <form onSubmit={handleSuperAdmin} className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Bootstrap Super Admin</h2>
              <p className="text-xs text-[#94A3B8]">
                First-time SaaS platform administrator setup for managing multi-restaurant accounts.
              </p>
            </div>
            <input
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Platform Admin Name"
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-3 text-sm text-white"
            />
            <input
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="admin@dineflow.saas"
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-3 text-sm text-white"
            />
            <input
              type="password"
              required
              minLength={6}
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-3 text-sm text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#A78BFA] py-3 text-sm font-semibold text-[#0F172A] cursor-pointer"
            >
              {busy ? 'Initializing...' : 'Initialize Super Admin'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

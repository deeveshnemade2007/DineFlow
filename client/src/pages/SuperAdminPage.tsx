import { useEffect, useState } from 'react';
import { Building2, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';

export function SuperAdminPage() {
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiRequest<{ restaurants: any[] }>('/operations/super-admin/overview');
      setRestaurants(res.restaurants);
    } catch (err: any) {
      setError(err.message || 'Failed to load SaaS tenants');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateTenant = async (id: string, patch: Record<string, unknown>) => {
    await apiRequest(`/operations/super-admin/restaurants/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await load();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#22D3EE]/15 text-[#22D3EE]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-white">DineFlow SaaS Super Admin</h1>
          <p className="text-xs text-[#94A3B8]">
            Manage multi-restaurant accounts, subscription tiers, table limits, and platform usage.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {restaurants.length === 0 ? (
        <div className="bento-card rounded-3xl p-10 text-center text-sm text-[#94A3B8]">
          No restaurants registered on this platform instance yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {restaurants.map((r) => (
            <div key={r.id} className="bento-card rounded-3xl p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <Building2 className="h-5 w-5 text-[#A78BFA]" />
                  <div>
                    <h3 className="font-subheading text-base font-bold text-white">{r.name}</h3>
                    <div className="font-mono-num text-[11px] text-[#94A3B8]">/{r.slug}</div>
                  </div>
                </div>
                <span className="rounded-full bg-[#7C3AED]/25 px-3 py-1 text-[10px] font-bold text-[#EDE9FE]">
                  {r.subscriptionPlan} • {r.subscriptionStatus}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 rounded-2xl bg-[#0B0F14]/80 p-3 text-center text-xs">
                <div>
                  <div className="text-[#94A3B8]">Tables</div>
                  <div className="font-mono-num font-bold text-white">{r._count.tables}</div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Orders</div>
                  <div className="font-mono-num font-bold text-[#22D3EE]">{r._count.orders}</div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Menu</div>
                  <div className="font-mono-num font-bold text-white">{r._count.menuItems}</div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Users</div>
                  <div className="font-mono-num font-bold text-white">{r._count.users}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  value={r.subscriptionPlan}
                  onChange={(e) => updateTenant(r.id, { subscriptionPlan: e.target.value })}
                  className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-1.5 text-white"
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
                <button
                  onClick={() => updateTenant(r.id, { isActive: !r.isActive, subscriptionStatus: r.isActive ? 'SUSPENDED' : 'ACTIVE' })}
                  className={`rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                    r.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {r.isActive ? 'Active Tenant' : 'Suspended'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

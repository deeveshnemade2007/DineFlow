import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChefHat, Clock, Flame, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { getSocket } from '../lib/socket';

export function KitchenDashboardPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [stations, setStations] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [selectedStation, setSelectedStation] = useState('ALL');
  const [viewMode, setViewMode] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE');
  const [nowTick, setNowTick] = useState(Date.now());
  const [showStockModal, setShowStockModal] = useState(false);

  const loadKds = useCallback(async () => {
    const [ordRes, menuRes] = await Promise.all([
      apiRequest<{ orders: any[]; stations: any[] }>(`/orders?stationId=${selectedStation}`),
      apiRequest<{ items: any[] }>('/menu/manage'),
    ]);
    setOrders(ordRes.orders);
    setStations(ordRes.stations);
    setMenuItems(menuRes.items);
  }, [selectedStation]);

  useEffect(() => {
    loadKds().catch(() => {});
  }, [loadKds]);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 15000);
    const poll = setInterval(() => {
      if (!document.hidden) loadKds().catch(() => {});
    }, 12000);
    const socket = getSocket();
    const onChange = () => loadKds().catch(() => {});
    socket.on('order:created', onChange);
    socket.on('order:updated', onChange);
    socket.on('menu:updated', onChange);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
      socket.off('order:created', onChange);
      socket.off('order:updated', onChange);
      socket.off('menu:updated', onChange);
    };
  }, [loadKds]);

  const updateOrderStatus = async (orderId: string, status: string, extra?: Record<string, unknown>) => {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra }),
    });
    await loadKds();
  };

  const updateItemStatus = async (itemId: string, status: string) => {
    await apiRequest(`/orders/items/${itemId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadKds();
  };

  const toggleMenuAvailability = async (itemId: string, isAvailable: boolean) => {
    await apiRequest(`/menu/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    });
    await loadKds();
  };

  const filteredOrders = useMemo(() => {
    if (viewMode === 'ACTIVE') {
      return orders.filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
    }
    return orders.filter((o) => ['SERVED', 'COMPLETED', 'CANCELLED'].includes(o.status));
  }, [orders, viewMode]);

  const pendingCount = orders.filter((o) => o.status === 'NEW' || o.status === 'ACCEPTED').length;
  const preparingCount = orders.filter((o) => o.status === 'PREPARING').length;
  const readyCount = orders.filter((o) => o.status === 'READY').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F59E0B]/15 text-[#F59E0B]">
            <ChefHat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Kitchen Display System (KDS)</h1>
            <p className="text-xs text-[#94A3B8]">
              Live multi-station preparation board • Auto-routed by dish station
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowStockModal(true)}
            className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 cursor-pointer"
          >
            Mark Unavailable Dishes
          </button>
          <div className="flex rounded-xl border border-[#A78BFA]/20 bg-[#0F172A] p-1">
            {(['ACTIVE', 'COMPLETED'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === m ? 'bg-[#7C3AED] text-white' : 'text-[#94A3B8]'
                }`}
              >
                {m === 'ACTIVE' ? 'Live Queue' : 'History'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Kitchen Stats Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bento-card rounded-2xl p-4">
          <div className="text-xs text-[#94A3B8]">Incoming / Pending</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[#22D3EE]">{pendingCount}</div>
        </div>
        <div className="bento-card rounded-2xl p-4">
          <div className="text-xs text-[#94A3B8]">Preparing Now</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-amber-400">{preparingCount}</div>
        </div>
        <div className="bento-card rounded-2xl p-4">
          <div className="text-xs text-[#94A3B8]">Ready to Serve</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-emerald-400">{readyCount}</div>
        </div>
      </div>

      {/* Station Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setSelectedStation('ALL')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
            selectedStation === 'ALL' ? 'bg-[#22D3EE] text-[#0F172A]' : 'bg-[#131C2E] text-[#94A3B8]'
          }`}
        >
          All Stations
        </button>
        {stations.map((st) => (
          <button
            key={st.id}
            onClick={() => setSelectedStation(st.id)}
            className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              selectedStation === st.id ? 'bg-[#22D3EE] text-[#0F172A]' : 'bg-[#131C2E] text-[#94A3B8]'
            }`}
          >
            {st.name}
          </button>
        ))}
      </div>

      {/* Ticket Grid */}
      {filteredOrders.length === 0 ? (
        <div className="bento-card rounded-3xl p-12 text-center text-sm text-[#94A3B8]">
          No {viewMode === 'ACTIVE' ? 'active' : 'completed'} kitchen tickets in this station view.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredOrders.map((ord) => {
            const elapsedMin = Math.max(0, Math.floor((nowTick - new Date(ord.createdAt).getTime()) / 60000));
            const maxPrep = Math.max(...ord.items.map((i: any) => i.prepTimeMinutes || 15), 15);
            const isOverdue = elapsedMin > maxPrep && ['NEW', 'ACCEPTED', 'PREPARING'].includes(ord.status);

            return (
              <div
                key={ord.id}
                className={`bento-card rounded-3xl p-5 flex flex-col justify-between space-y-4 ${
                  isOverdue || ord.isDelayed ? 'border-red-500/60' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-base font-bold text-[#22D3EE]">
                          {ord.orderNumber}
                        </span>
                        <span className="rounded-lg bg-[#7C3AED]/25 px-2.5 py-0.5 text-xs font-bold text-white">
                          {ord.table?.label}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-[#94A3B8]">
                        <Clock className="h-3.5 w-3.5" />
                        <span className="font-mono-num">{elapsedMin}m elapsed</span>
                        {(isOverdue || ord.isDelayed) && (
                          <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            DELAYED
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="rounded-full bg-[#0B0F14] px-3 py-1 text-xs font-bold text-amber-300">
                      {ord.status}
                    </span>
                  </div>

                  {ord.specialInstructions && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      Note: {ord.specialInstructions}
                    </div>
                  )}

                  <div className="divide-y divide-[#A78BFA]/10">
                    {ord.items.map((oi: any) => {
                      let customs: Array<{ optionName: string }> = [];
                      try {
                        customs = JSON.parse(oi.customizationsJson || '[]');
                      } catch {
                        customs = [];
                      }
                      return (
                        <div key={oi.id} className="py-2.5 flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-white">
                              <span className="font-mono-num text-[#22D3EE]">{oi.quantity}×</span> {oi.itemName}
                            </div>
                            {customs.length > 0 && (
                              <div className="text-[11px] text-[#A78BFA]">
                                {customs.map((c) => c.optionName).join(', ')}
                              </div>
                            )}
                            {oi.specialNote && (
                              <div className="text-[11px] text-amber-300">"{oi.specialNote}"</div>
                            )}
                            <div className="mt-0.5 text-[10px] text-[#94A3B8]">
                              {oi.kitchenStation?.name || 'General'} • {oi.prepTimeMinutes}m prep
                            </div>
                          </div>
                          {viewMode === 'ACTIVE' && (
                            <div className="flex flex-col gap-1">
                              {oi.status !== 'READY' && oi.status !== 'SERVED' ? (
                                <button
                                  onClick={() => updateItemStatus(oi.id, 'READY')}
                                  className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                                >
                                  Item Ready
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {oi.status}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {viewMode === 'ACTIVE' && (
                  <div className="flex flex-wrap gap-2 border-t border-[#A78BFA]/15 pt-3">
                    {ord.status === 'NEW' && (
                      <button
                        onClick={() => updateOrderStatus(ord.id, 'ACCEPTED')}
                        className="flex-1 rounded-xl bg-[#7C3AED] py-2.5 text-xs font-bold text-white cursor-pointer"
                      >
                        Accept
                      </button>
                    )}
                    {(ord.status === 'NEW' || ord.status === 'ACCEPTED') && (
                      <button
                        onClick={() => updateOrderStatus(ord.id, 'PREPARING')}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-[#0F172A] cursor-pointer"
                      >
                        <Flame className="h-3.5 w-3.5" />
                        Start Prep
                      </button>
                    )}
                    {ord.status !== 'READY' && (
                      <button
                        onClick={() => updateOrderStatus(ord.id, 'READY')}
                        className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-[#0F172A] cursor-pointer"
                      >
                        Mark Ready
                      </button>
                    )}
                    {!ord.isDelayed && ord.status !== 'READY' && (
                      <button
                        onClick={() =>
                          updateOrderStatus(ord.id, ord.status, {
                            isDelayed: true,
                            delayReason: 'High kitchen load',
                          })
                        }
                        className="rounded-xl border border-red-500/40 px-3 py-2 text-xs font-semibold text-red-300 cursor-pointer"
                      >
                        Flag Delay
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Unavailable Dishes Modal */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bento-card w-full max-w-lg max-h-[80vh] overflow-y-auto rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Report Dish Availability</h3>
              <button onClick={() => setShowStockModal(false)} className="text-[#94A3B8] hover:text-white cursor-pointer">
                <XCircle className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-[#A78BFA]/10">
              {menuItems.map((mi) => (
                <div key={mi.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-white">{mi.name}</div>
                    <div className="text-[#94A3B8]">{mi.category?.name}</div>
                  </div>
                  <button
                    onClick={() => toggleMenuAvailability(mi.id, !mi.isAvailable)}
                    className={`rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                      mi.isAvailable
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    {mi.isAvailable ? 'Available' : 'Marked Unavailable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

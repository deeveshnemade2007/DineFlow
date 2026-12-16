import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BrainCircuit,
  CalendarClock,
  ChefHat,
  CreditCard,
  DollarSign,
  Download,
  Grid2X2,
  LayoutDashboard,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  Tag,
  Trash2,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { getSocket } from '../lib/socket';
import { useAuth } from '../context/AuthContext';
import { InteractiveFloorMap } from '../components/InteractiveFloorMap';
import { OwnerModulesPanel } from '../components/OwnerModulesPanel';

const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'floor-map', label: 'Live Floor Map', icon: Grid2X2 },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'kitchen', label: 'Kitchen', icon: ChefHat },
  { id: 'menu', label: 'Menu Management', icon: UtensilsCrossed },
  { id: 'tables-qr', label: 'Tables & QR Codes', icon: QrCode },
  { id: 'reservations', label: 'Reservations', icon: CalendarClock },
  { id: 'staff', label: 'Staff Management', icon: Users },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'billing', label: 'Billing & Payments', icon: CreditCard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'coupons', label: 'Offers & Coupons', icon: Tag },
  { id: 'analytics', label: 'Analytics & AI', icon: BrainCircuit },
  { id: 'expenses', label: 'Expenses', icon: DollarSign },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

const CHART_COLORS = ['#7C3AED', '#22D3EE', '#A78BFA', '#22C55E', '#F59E0B', '#EC4899'];

export function OwnerDashboardPage() {
  const { user, refreshUser } = useAuth();
  const sym = user?.restaurant?.currencySymbol || '₹';

  const [activeNav, setActiveNav] = useState<string>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dateRange, setDateRange] = useState<'today' | 'yesterday' | '7d' | '30d'>('today');

  const [overview, setOverview] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [menuData, setMenuData] = useState<{ categories: any[]; items: any[]; stations: any[] }>({
    categories: [],
    items: [],
    stations: [],
  });
  const [tablesData, setTablesData] = useState<any[]>([]);
  const [qrImages, setQrImages] = useState<Record<string, { dataUrl: string; targetUrl: string }>>({});

  // Menu form state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [mName, setMName] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mPrice, setMPrice] = useState('');
  const [mCatId, setMCatId] = useState('');
  const [mStationId, setMStationId] = useState('');
  const [mDiet, setMDiet] = useState<'VEG' | 'NON_VEG' | 'VEGAN' | 'EGG'>('VEG');
  const [mPrep, setMPrep] = useState(15);
  const [mSpicy, setMSpicy] = useState(0);
  const [mImage, setMImage] = useState('');

  const [newTableCap, setNewTableCap] = useState(4);

  const loadCore = useCallback(async () => {
    const [ov, ord, mn, fl] = await Promise.all([
      apiRequest(`/analytics/overview?range=${dateRange}`),
      apiRequest<{ orders: any[] }>('/orders'),
      apiRequest<{ categories: any[]; items: any[]; stations: any[] }>('/menu/manage'),
      apiRequest<{ tables: any[] }>('/tables/floor-map'),
    ]);
    setOverview(ov);
    setOrders(ord.orders);
    setMenuData(mn);
    setTablesData(fl.tables);
    if (!mCatId && mn.categories[0]) setMCatId(mn.categories[0].id);
    if (!mStationId && mn.stations[0]) setMStationId(mn.stations[0].id);
  }, [dateRange, mCatId, mStationId]);

  useEffect(() => {
    loadCore().catch(() => {});
  }, [loadCore]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => loadCore().catch(() => {});
    const poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, 15000);
    socket.on('order:created', refresh);
    socket.on('order:updated', refresh);
    socket.on('payment:completed', refresh);
    socket.on('floor:updated', refresh);
    socket.on('menu:updated', refresh);
    return () => {
      clearInterval(poll);
      socket.off('order:created', refresh);
      socket.off('order:updated', refresh);
      socket.off('payment:completed', refresh);
      socket.off('floor:updated', refresh);
      socket.off('menu:updated', refresh);
    };
  }, [loadCore]);

  const fetchQr = async (tableId: string) => {
    const res = await apiRequest<{ dataUrl: string; targetUrl: string }>(
      `/tables/${tableId}/qr-image?origin=${encodeURIComponent(window.location.origin)}`
    );
    setQrImages((prev) => ({ ...prev, [tableId]: res }));
  };

  useEffect(() => {
    if (activeNav === 'tables-qr' && tablesData.length > 0) {
      const missing = tablesData.filter((t) => !qrImages[t.id]);
      if (missing.length > 0) {
        Promise.all(missing.slice(0, 4).map((t) => fetchQr(t.id).catch(() => {}))).then(() => {
          missing.slice(4).forEach((t) => fetchQr(t.id).catch(() => {}));
        });
      }
    }
  }, [activeNav, tablesData, qrImages]);

  const saveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: mName,
      description: mDesc,
      price: Number(mPrice),
      categoryId: mCatId,
      kitchenStationId: mStationId || null,
      dietaryType: mDiet,
      prepTimeMinutes: Number(mPrep),
      spicyLevel: Number(mSpicy),
      imageUrl: mImage.trim() || null,
    };

    if (editingItemId) {
      await apiRequest(`/menu/items/${editingItemId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/menu/items', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    setEditingItemId(null);
    setMName('');
    setMDesc('');
    setMPrice('');
    setMImage('');
    await loadCore();
  };

  const kpis = overview?.kpis;
  const charts = overview?.charts;

  return (
    <div className="flex min-h-[calc(100vh-64px)]">
      {/* Collapsible Sidebar */}
      <aside
        className={`shrink-0 border-r border-[#A78BFA]/15 bg-[#0F172A]/95 transition-all duration-200 ${
          sidebarOpen ? 'w-64' : 'w-16'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#A78BFA]/10 px-3 py-3">
          {sidebarOpen && (
            <span className="truncate font-subheading text-xs font-bold uppercase tracking-wider text-[#22D3EE]">
              {user?.restaurant?.name || 'DineFlow Console'}
            </span>
          )}
          <button
            onClick={() => setSidebarOpen((s) => !s)}
            className="rounded-lg p-1.5 text-[#94A3B8] hover:text-white cursor-pointer"
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
        </div>

        <nav className="space-y-1 p-2">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#7C3AED]/70 text-white shadow-md shadow-[#7C3AED]/20'
                    : 'text-[#94A3B8] hover:bg-[#131C2E] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden p-4 sm:p-6 space-y-6">
        {/* OVERVIEW */}
        {activeNav === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">Restaurant Command Overview</h1>
                <p className="text-xs text-[#94A3B8]">
                  Live database metrics &amp; revenue charts — zero hardcoded sample figures.
                </p>
              </div>
              <div className="flex gap-1.5 rounded-xl border border-[#A78BFA]/20 bg-[#0F172A] p-1">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: '7d', label: '7 Days' },
                    { id: '30d', label: '30 Days' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setDateRange(r.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      dateRange === r.id ? 'bg-[#7C3AED] text-white' : 'text-[#94A3B8]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bento KPI Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { label: 'Revenue', val: `${sym}${(kpis?.totalRevenue ?? 0).toFixed(2)}`, accent: 'text-[#22D3EE]' },
                { label: 'Total Orders', val: kpis?.totalOrders ?? 0, accent: 'text-white' },
                {
                  label: 'Tables Occupied / Total',
                  val: `${kpis?.occupiedTables ?? 0} / ${kpis?.totalTables ?? 0}`,
                  accent: 'text-[#A78BFA]',
                },
                { label: 'Pending Orders', val: kpis?.pendingOrders ?? 0, accent: 'text-amber-300' },
                { label: 'Avg Order Value', val: `${sym}${(kpis?.avgOrderValue ?? 0).toFixed(2)}`, accent: 'text-emerald-300' },
              ].map((kpi) => (
                <div key={kpi.label} className="bento-card rounded-2xl p-4">
                  <div className="text-[11px] text-[#94A3B8]">{kpi.label}</div>
                  <div className={`mt-1.5 font-mono-num text-xl font-bold ${kpi.accent}`}>{kpi.val}</div>
                </div>
              ))}
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="bento-card rounded-3xl p-5">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                  <BarChart3 className="h-4 w-4 text-[#22D3EE]" />
                  Revenue Over Time
                </div>
                {!(charts?.revenueOverTime || []).length ? (
                  <div className="flex h-56 items-center justify-center text-xs text-[#94A3B8]">
                    No revenue recorded in this period yet.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={charts.revenueOverTime}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                        <YAxis stroke="#94A3B8" fontSize={11} />
                        <Tooltip />
                        <Area type="monotone" dataKey="revenue" stroke="#22D3EE" fill="#7C3AED" fillOpacity={0.35} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="bento-card rounded-3xl p-5">
                <div className="mb-3 text-sm font-bold text-white">Popular Dishes (Quantity Sold)</div>
                {!(charts?.popularDishes || []).length ? (
                  <div className="flex h-56 items-center justify-center text-xs text-[#94A3B8]">
                    No dish orders recorded in this period yet.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.popularDishes}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                        <YAxis stroke="#94A3B8" fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="quantity" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="bento-card rounded-3xl p-5">
                <div className="mb-3 text-sm font-bold text-white">Revenue by Category</div>
                {!(charts?.revenueByCategory || []).length ? (
                  <div className="flex h-56 items-center justify-center text-xs text-[#94A3B8]">
                    No category sales yet.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={charts.revenueByCategory} dataKey="revenue" nameKey="category" outerRadius={80} label>
                          {charts.revenueByCategory.map((_: any, i: number) => (
                            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="bento-card rounded-3xl p-5">
                <div className="mb-3 text-sm font-bold text-white">Table Utilization</div>
                {!(charts?.tableUtilization || []).length ? (
                  <div className="flex h-56 items-center justify-center text-xs text-[#94A3B8]">
                    Add tables to track utilization.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.tableUtilization}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="label" stroke="#94A3B8" fontSize={10} />
                        <YAxis stroke="#94A3B8" fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="revenue" fill="#22D3EE" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* LIVE FLOOR MAP */}
        {activeNav === 'floor-map' && <InteractiveFloorMap />}

        {/* ORDERS */}
        {activeNav === 'orders' && (
          <div className="bento-card rounded-3xl p-5 space-y-4">
            <h2 className="font-display text-xl font-bold text-white">All Restaurant Orders ({orders.length})</h2>
            {orders.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">No orders placed yet. Share a table QR code to receive orders.</p>
            ) : (
              <div className="space-y-3">
                {orders.map((o) => (
                  <div key={o.id} className="rounded-2xl bg-[#0B0F14]/80 p-4 text-xs flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-mono-num font-bold text-[#22D3EE]">
                        {o.orderNumber} • {o.table?.label} • {sym}{o.totalAmount.toFixed(2)}
                      </div>
                      <div className="mt-1 text-[#EDE9FE]">
                        {o.items.map((i: any) => `${i.quantity}× ${i.itemName}`).join(', ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].map((st) => (
                        <button
                          key={st}
                          onClick={async () => {
                            await apiRequest(`/orders/${o.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: st }),
                            });
                            await loadCore();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                            o.status === st ? 'bg-[#7C3AED] text-white' : 'bg-[#131C2E] text-[#94A3B8]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* KITCHEN SHORTCUT */}
        {activeNav === 'kitchen' && (
          <div className="bento-card rounded-3xl p-8 text-center space-y-4">
            <ChefHat className="mx-auto h-10 w-10 text-[#F59E0B]" />
            <h2 className="font-display text-xl font-bold text-white">Dedicated Kitchen Display System (KDS)</h2>
            <p className="text-xs text-[#94A3B8]">
              Open the full-screen high-contrast Chef KDS across Indian, Chinese, Continental, Beverage, and Dessert stations.
            </p>
            <Link
              to="/kitchen"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-6 py-3 text-xs font-bold text-white"
            >
              Launch Full KDS View
            </Link>
          </div>
        )}

        {/* MENU MANAGEMENT */}
        {activeNav === 'menu' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <form onSubmit={saveMenuItem} className="bento-card rounded-3xl p-5 space-y-3">
              <h3 className="font-subheading text-base font-bold text-white">
                {editingItemId ? 'Edit Dish' : 'Add Dish to Menu'}
              </h3>
              <input required value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Dish Name (e.g. Paneer Tikka)" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <textarea value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Description..." rows={2} className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] p-3 text-xs text-white" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" step="0.01" min={0} value={mPrice} onChange={(e) => setMPrice(e.target.value)} placeholder={`Cost (${sym})`} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
                <select value={mDiet} onChange={(e) => setMDiet(e.target.value as any)} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
                  <option value="VEG">VEG</option>
                  <option value="NON_VEG">NON_VEG</option>
                  <option value="VEGAN">VEGAN</option>
                  <option value="EGG">EGG</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={mCatId} onChange={(e) => setMCatId(e.target.value)} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
                  {menuData.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select value={mStationId} onChange={(e) => setMStationId(e.target.value)} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
                  {menuData.stations.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={1} value={mPrep} onChange={(e) => setMPrep(Number(e.target.value))} placeholder="Prep mins" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
                <input type="number" min={0} max={3} value={mSpicy} onChange={(e) => setMSpicy(Number(e.target.value))} placeholder="Spicy (0-3)" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              </div>
              <input value={mImage} onChange={(e) => setMImage(e.target.value)} placeholder="Food Image URL (optional)" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <div className="flex gap-2">
                <button type="submit" className="flex-1 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-2.5 text-xs font-bold text-white cursor-pointer">
                  {editingItemId ? 'Update Dish' : 'Add Menu Item'}
                </button>
                {editingItemId && (
                  <button type="button" onClick={() => { setEditingItemId(null); setMName(''); setMPrice(''); }} className="rounded-xl border border-[#A78BFA]/30 px-3 text-xs text-[#94A3B8] cursor-pointer">
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="bento-card rounded-3xl p-5 lg:col-span-2 space-y-3">
              <h3 className="font-subheading text-base font-bold text-white">Editable Menu Card ({menuData.items.length})</h3>
              {menuData.items.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No dishes added yet. Create your first dish on the left.</p>
              ) : (
                <div className="space-y-2.5">
                  {menuData.items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0B0F14]/80 p-3.5 text-xs">
                      <div>
                        <div className="font-semibold text-white">
                          {item.name} <span className="font-mono-num text-[#22D3EE]">• {sym}{item.price.toFixed(2)}</span>
                        </div>
                        <div className="text-[#94A3B8]">
                          {item.category?.name} • {item.kitchenStation?.name || 'General'} • {item.dietaryType}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={async () => {
                            await apiRequest(`/menu/items/${item.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isAvailable: !item.isAvailable }),
                            });
                            await loadCore();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            item.isAvailable ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {item.isAvailable ? 'Available' : 'Disabled'}
                        </button>
                        <button
                          onClick={() => {
                            setEditingItemId(item.id);
                            setMName(item.name);
                            setMDesc(item.description);
                            setMPrice(String(item.price));
                            setMCatId(item.categoryId);
                            setMStationId(item.kitchenStationId || '');
                            setMDiet(item.dietaryType);
                            setMPrep(item.prepTimeMinutes);
                            setMSpicy(item.spicyLevel);
                            setMImage(item.imageUrl || '');
                          }}
                          className="rounded-lg bg-[#131C2E] px-2.5 py-1 text-[11px] text-[#EDE9FE] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          onClick={async () => {
                            await apiRequest(`/menu/items/${item.id}`, { method: 'DELETE' });
                            await loadCore();
                          }}
                          className="rounded-lg bg-red-500/10 p-1.5 text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TABLES & QR CODES */}
        {activeNav === 'tables-qr' && (
          <div className="space-y-5">
            <div className="bento-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Tables &amp; Unique QR Codes</h2>
                <p className="text-xs text-[#94A3B8]">
                  Owner &amp; Manager control: add/remove tables, download print-ready QR codes, or regenerate tokens.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={newTableCap}
                  onChange={(e) => setNewTableCap(Number(e.target.value))}
                  className="w-20 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white"
                  title="Seats"
                />
                <button
                  onClick={async () => {
                    await apiRequest('/tables', {
                      method: 'POST',
                      body: JSON.stringify({ capacity: Number(newTableCap) }),
                    });
                    await loadCore();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Add New Table &amp; QR
                </button>
              </div>
            </div>

            {tablesData.length === 0 ? (
              <div className="bento-card rounded-3xl p-10 text-center text-sm text-[#94A3B8]">
                No tables yet. Click &ldquo;Add New Table &amp; QR&rdquo; to generate Table 1 and its signed QR code.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tablesData.map((t) => {
                  const qr = qrImages[t.id];
                  const targetPath = t.qrCodes?.[0] ? `/dine/${t.qrCodes[0].token}` : '#';
                  return (
                    <div key={t.id} className="bento-card rounded-3xl p-5 space-y-3 text-center">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-white">{t.label}</span>
                        <span className="font-mono-num text-xs text-[#A78BFA]">{t.capacity} seats</span>
                      </div>
                      {qr ? (
                        <img
                          src={qr.dataUrl}
                          alt={t.label}
                          className="mx-auto h-40 w-40 rounded-2xl border border-[#A78BFA]/30 bg-white p-2"
                        />
                      ) : (
                        <div className="mx-auto flex h-40 w-40 items-center justify-center rounded-2xl bg-[#0B0F14] text-xs text-[#94A3B8]">
                          Loading QR...
                        </div>
                      )}
                      <div className="flex flex-wrap justify-center gap-2 text-xs">
                        <Link
                          to={targetPath}
                          className="rounded-xl bg-[#22D3EE]/15 px-3 py-1.5 font-semibold text-[#22D3EE]"
                        >
                          Open Customer Menu
                        </Link>
                        {qr && (
                          <a
                            href={qr.dataUrl}
                            download={`dineflow-table-${t.tableNumber}.png`}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#7C3AED] px-3 py-1.5 font-semibold text-white"
                          >
                            <Download className="h-3.5 w-3.5" /> PNG
                          </a>
                        )}
                        <button
                          onClick={async () => {
                            await apiRequest(`/tables/${t.id}/regenerate-qr`, { method: 'POST' });
                            await loadCore();
                            await fetchQr(t.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#A78BFA]/30 px-2.5 py-1.5 text-[#EDE9FE] cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            await apiRequest(`/tables/${t.id}`, { method: 'DELETE' });
                            await loadCore();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-500/35 px-2.5 py-1.5 text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* REMAINING MODULES */}
        {['reservations', 'staff', 'inventory', 'billing', 'customers', 'feedback', 'coupons', 'analytics', 'expenses', 'settings'].includes(
          activeNav
        ) && (
          <OwnerModulesPanel section={activeNav} sym={sym} onSettingsSaved={refreshUser} />
        )}
      </main>
    </div>
  );
}

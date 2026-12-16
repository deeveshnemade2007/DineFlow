import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Flame,
  MessageSquare,
  Minus,
  Plus,
  Receipt,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  Utensils,
  X,
} from 'lucide-react';
import { apiRequest, setTableSessionToken } from '../lib/api';
import { getSocket } from '../lib/socket';
import { DineFlowLogo } from '../components/DineFlowLogo';

interface CustomizationOpt {
  id: string;
  groupName: string;
  optionName: string;
  priceDelta: number;
  isAddon: boolean;
}

interface MenuItemData {
  id: string;
  name: string;
  description: string;
  price: number;
  effectivePrice: number;
  imageUrl?: string | null;
  dietaryType: string;
  spicyLevel: number;
  prepTimeMinutes: number;
  isAvailable: boolean;
  isSpecialOffer: boolean;
  offerPrice?: number | null;
  allergensList: string[];
  ingredientsText: string;
  popularityScore: number;
  category: { id: string; name: string };
  customizations: CustomizationOpt[];
}

interface CartEntry {
  key: string;
  menuItem: MenuItemData;
  quantity: number;
  customizationIds: string[];
  customizationLabels: string[];
  customizationDelta: number;
  specialNote: string;
}

export function CustomerMenuPage() {
  const { qrToken } = useParams<{ qrToken: string }>();
  const [sessionToken, setSessionTokenState] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<any>(null);
  const [restaurant, setRestaurant] = useState<any>(null);
  const [table, setTable] = useState<any>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [menuItems, setMenuItems] = useState<MenuItemData[]>([]);
  const [recommendations, setRecommendations] = useState<MenuItemData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'services' | 'bill'>('menu');
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [dietFilter, setDietFilter] = useState<'ALL' | 'VEG' | 'NON_VEG'>('ALL');
  const [sortBy, setSortBy] = useState<'POPULAR' | 'PRICE_ASC' | 'PRICE_DESC'>('POPULAR');

  // Cart & Customization Modal
  const [guestLabel, setGuestLabel] = useState('Guest 1');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [orderInstructions, setOrderInstructions] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [inspectItem, setInspectItem] = useState<MenuItemData | null>(null);
  const [modalCustoms, setModalCustoms] = useState<string[]>([]);
  const [modalNote, setModalNote] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  // Services, Chat & Feedback
  const [serviceMessage, setServiceMessage] = useState('');
  const [chatText, setChatText] = useState('');
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');

  // Billing & Split Payment
  const [splitMode, setSplitMode] = useState<'FULL' | 'EQUAL' | 'BY_ITEMS' | 'CUSTOM'>('FULL');
  const [splitPeople, setSplitPeople] = useState(2);
  const [customPayAmount, setCustomPayAmount] = useState('');
  const [selectedBillItemIds, setSelectedBillItemIds] = useState<string[]>([]);
  const [payMethod, setPayMethod] = useState<'UPI' | 'RAZORPAY' | 'CARD' | 'CASH'>('UPI');
  const [paying, setPaying] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadSessionState = useCallback(async (tok: string) => {
    const res = await apiRequest<{ session: any }>('/qr/session/state', {
      tableSessionToken: tok,
    });
    setSessionData(res.session);
  }, []);

  const loadMenu = useCallback(async (tok: string) => {
    const res = await apiRequest<{
      categories: Array<{ id: string; name: string }>;
      items: MenuItemData[];
    }>('/menu/customer', { tableSessionToken: tok });
    setCategories(res.categories);
    setMenuItems(res.items);
  }, []);

  useEffect(() => {
    if (!qrToken) return;
    let active = true;

    async function bootstrap() {
      try {
        setLoading(true);
        const resolved = await apiRequest<{
          sessionToken: string;
          restaurant: any;
          table: any;
        }>(`/qr/resolve/${qrToken}`, {
          method: 'POST',
          body: JSON.stringify({ guestCount: 1 }),
        });

        if (!active) return;
        setTableSessionToken(resolved.sessionToken, qrToken);
        setSessionTokenState(resolved.sessionToken);
        setRestaurant(resolved.restaurant);
        setTable(resolved.table);

        await Promise.all([
          loadMenu(resolved.sessionToken),
          loadSessionState(resolved.sessionToken),
        ]);

        const socket = getSocket();
        socket.emit('join:table-session', { sessionToken: resolved.sessionToken });
      } catch (err: any) {
        if (active) setError(err.message || 'Could not open table QR menu');
      } finally {
        if (active) setLoading(false);
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [qrToken, loadMenu, loadSessionState]);

  // Real-time Socket listeners + 5s serverless polling fallback
  useEffect(() => {
    if (!sessionToken) return;
    const socket = getSocket();

    const refreshAll = () => {
      loadSessionState(sessionToken).catch(() => {});
    };
    const refreshMenu = () => {
      loadMenu(sessionToken).catch(() => {});
    };

    const poll = setInterval(() => {
      if (!document.hidden) refreshAll();
    }, 12000);

    socket.on('order:created', refreshAll);
    socket.on('order:updated', (ord: any) => {
      refreshAll();
      if (ord?.status) showToast(`Order ${ord.orderNumber} is now ${ord.status}`);
    });
    socket.on('service:created', refreshAll);
    socket.on('service:updated', refreshAll);
    socket.on('service:message', refreshAll);
    socket.on('bill:updated', refreshAll);
    socket.on('payment:completed', () => {
      refreshAll();
      showToast('Payment recorded successfully!');
    });
    socket.on('menu:updated', refreshMenu);
    socket.on('session:closed', () => {
      showToast('Table session closed by staff. Thank you for dining with us!');
      refreshAll();
    });

    return () => {
      clearInterval(poll);
      socket.off('order:created', refreshAll);
      socket.off('order:updated');
      socket.off('service:created', refreshAll);
      socket.off('service:updated', refreshAll);
      socket.off('service:message', refreshAll);
      socket.off('bill:updated', refreshAll);
      socket.off('payment:completed');
      socket.off('menu:updated', refreshMenu);
      socket.off('session:closed');
    };
  }, [sessionToken, loadSessionState, loadMenu]);

  // AI Complementary recommendations whenever cart changes
  useEffect(() => {
    if (!sessionToken) return;
    apiRequest<{ recommendations: MenuItemData[] }>('/analytics/customer/recommendations', {
      method: 'POST',
      tableSessionToken: sessionToken,
      body: JSON.stringify({ cartItemIds: cart.map((c) => c.menuItem.id) }),
    })
      .then((res) => setRecommendations(res.recommendations))
      .catch(() => {});
  }, [sessionToken, cart]);

  const sym = restaurant?.currencySymbol || '₹';

  const filteredItems = useMemo(() => {
    const list = menuItems.filter((item) => {
      if (selectedCat !== 'ALL' && item.category.id !== selectedCat) return false;
      if (dietFilter === 'VEG' && item.dietaryType !== 'VEG' && item.dietaryType !== 'VEGAN') return false;
      if (dietFilter === 'NON_VEG' && item.dietaryType !== 'NON_VEG' && item.dietaryType !== 'EGG') return false;
      if (
        searchQuery &&
        !item.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !item.description.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'PRICE_ASC') return [...list].sort((a, b) => a.effectivePrice - b.effectivePrice);
    if (sortBy === 'PRICE_DESC') return [...list].sort((a, b) => b.effectivePrice - a.effectivePrice);
    return [...list].sort((a, b) => b.popularityScore - a.popularityScore);
  }, [menuItems, selectedCat, dietFilter, searchQuery, sortBy]);

  const addToCart = (item: MenuItemData, customIds: string[] = [], note = '') => {
    if (!item.isAvailable) return;
    const selectedOpts = item.customizations.filter((c) => customIds.includes(c.id));
    const delta = selectedOpts.reduce((s, c) => s + c.priceDelta, 0);
    const key = `${item.id}:${[...customIds].sort().join(',')}:${note}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          menuItem: item,
          quantity: 1,
          customizationIds: customIds,
          customizationLabels: selectedOpts.map((o) => `${o.optionName} (+${sym}${o.priceDelta})`),
          customizationDelta: delta,
          specialNote: note,
        },
      ];
    });
    showToast(`Added ${item.name} to cart`);
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const cartSubtotal = cart.reduce(
    (s, c) => s + (c.menuItem.effectivePrice + c.customizationDelta) * c.quantity,
    0
  );
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const placeOrder = async () => {
    if (!sessionToken || cart.length === 0) return;
    setPlacingOrder(true);
    try {
      await apiRequest('/orders/customer', {
        method: 'POST',
        tableSessionToken: sessionToken,
        body: JSON.stringify({
          guestLabel,
          couponCode: couponCode.trim() || undefined,
          specialInstructions: orderInstructions.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            customizationIds: c.customizationIds,
            specialNote: c.specialNote || undefined,
          })),
        }),
      });
      setCart([]);
      setCouponCode('');
      setOrderInstructions('');
      setCartOpen(false);
      await loadSessionState(sessionToken);
      setActiveTab('orders');
      showToast('Order sent to Kitchen Display!');
    } catch (err: any) {
      showToast(err.message || 'Failed to place order');
    } finally {
      setPlacingOrder(false);
    }
  };

  const submitServiceRequest = async (category: string, customMsg?: string) => {
    if (!sessionToken) return;
    try {
      await apiRequest('/service/customer/request', {
        method: 'POST',
        tableSessionToken: sessionToken,
        body: JSON.stringify({
          category,
          message: customMsg ?? (serviceMessage.trim() || undefined),
        }),
      });
      if (!customMsg) setServiceMessage('');
      await loadSessionState(sessionToken);
      showToast(`Service request (${category.replace(/_/g, ' ')}) sent!`);
    } catch (err: any) {
      showToast(err.message || 'Failed to send request');
    }
  };

  const sendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken || !chatText.trim()) return;
    try {
      await apiRequest('/service/customer/message', {
        method: 'POST',
        tableSessionToken: sessionToken,
        body: JSON.stringify({ body: chatText.trim(), senderName: guestLabel }),
      });
      setChatText('');
      await loadSessionState(sessionToken);
    } catch (err: any) {
      showToast(err.message || 'Failed to send message');
    }
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken) return;
    try {
      await apiRequest('/service/customer/feedback', {
        method: 'POST',
        tableSessionToken: sessionToken,
        body: JSON.stringify({
          customerName: guestLabel,
          rating,
          comment: feedbackComment.trim() || undefined,
        }),
      });
      setFeedbackComment('');
      await loadSessionState(sessionToken);
      showToast('Thank you for your feedback!');
    } catch (err: any) {
      showToast(err.message || 'Failed to submit feedback');
    }
  };

  const generateBill = async () => {
    if (!sessionToken) return;
    try {
      await apiRequest('/billing/customer/generate', {
        method: 'POST',
        tableSessionToken: sessionToken,
      });
      await loadSessionState(sessionToken);
      setActiveTab('bill');
      showToast('Consolidated bill ready');
    } catch (err: any) {
      showToast(err.message || 'No orders to bill yet');
    }
  };

  const activeBill = sessionData?.bills?.[0] || null;
  const remainingBalance = activeBill
    ? Math.max(0, Number((activeBill.totalAmount - activeBill.paidAmount).toFixed(2)))
    : 0;

  const computedPayAmount = useMemo(() => {
    if (!activeBill) return 0;
    if (splitMode === 'FULL') return remainingBalance;
    if (splitMode === 'EQUAL') {
      return Number(Math.min(remainingBalance, activeBill.totalAmount / Math.max(1, splitPeople)).toFixed(2));
    }
    if (splitMode === 'BY_ITEMS') {
      const sum = activeBill.items
        .filter((bi: any) => selectedBillItemIds.includes(bi.id) && !bi.isPaid)
        .reduce((s: number, bi: any) => s + bi.lineTotal, 0);
      // Include proportional tax/service
      const ratio = activeBill.subtotal > 0 ? activeBill.totalAmount / activeBill.subtotal : 1;
      return Number(Math.min(remainingBalance, sum * ratio).toFixed(2));
    }
    return Number(Math.min(remainingBalance, Number(customPayAmount) || 0).toFixed(2));
  }, [activeBill, splitMode, splitPeople, selectedBillItemIds, customPayAmount, remainingBalance]);

  const payBill = async () => {
    if (!sessionToken || !activeBill || computedPayAmount <= 0) return;
    setPaying(true);
    try {
      const idempotencyKey = `pay_${activeBill.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await apiRequest('/billing/customer/pay', {
        method: 'POST',
        tableSessionToken: sessionToken,
        body: JSON.stringify({
          method: payMethod,
          splitMode,
          amount: computedPayAmount,
          payerLabel: guestLabel,
          idempotencyKey,
          billItemIds: splitMode === 'BY_ITEMS' ? selectedBillItemIds : undefined,
          customerPhone: customerPhone.trim() || undefined,
        }),
      });
      setSelectedBillItemIds([]);
      setCustomPayAmount('');
      await loadSessionState(sessionToken);
      showToast(`Paid ${sym}${computedPayAmount.toFixed(2)} via ${payMethod}!`);
    } catch (err: any) {
      showToast(err.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center text-sm text-[#94A3B8]">
        Verifying table QR session...
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="bento-card rounded-3xl p-8">
          <h2 className="font-display text-xl font-bold text-red-400">QR Session Error</h2>
          <p className="mt-2 text-xs text-[#94A3B8]">{error}</p>
        </div>
      </div>
    );
  }

  const orders = sessionData?.orders || [];

  return (
    <div className="mx-auto max-w-5xl px-3 pb-28 pt-4 sm:px-6">
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#22D3EE]/40 bg-[#0F172A]/95 px-5 py-2.5 text-xs font-semibold text-[#22D3EE] shadow-xl">
          {toast}
        </div>
      )}

      {/* Restaurant & Table Header */}
      <div className="bento-card rounded-3xl p-4 sm:p-5 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <DineFlowLogo customLogoUrl={restaurant?.logoUrl} size={40} showWordmark={false} />
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">{restaurant?.name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span className="rounded-full bg-[#7C3AED]/25 px-2.5 py-0.5 font-mono-num font-semibold text-[#A78BFA]">
                {table?.label}
              </span>
              {table?.sectionName && <span>• {table.sectionName}</span>}
              <span>• Session Active</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            value={guestLabel}
            onChange={(e) => setGuestLabel(e.target.value)}
            aria-label="Your name at table"
            className="w-28 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-1.5 text-xs text-white"
            placeholder="Your Name"
          />
          {cartCount > 0 && (
            <button
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-4 py-2 text-xs font-semibold text-white shadow-lg cursor-pointer"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Cart ({cartCount}) • {sym}{cartSubtotal.toFixed(0)}
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="mb-5 grid grid-cols-4 gap-2 rounded-2xl border border-[#A78BFA]/15 bg-[#0F172A]/80 p-1.5">
        {[
          { id: 'menu', label: 'Menu', icon: Utensils },
          { id: 'orders', label: `Orders (${orders.length})`, icon: ChefHat },
          { id: 'services', label: 'Services', icon: BellRing },
          { id: 'bill', label: 'Pay Bill', icon: Receipt },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => {
                if (t.id === 'bill' && orders.length > 0 && !activeBill) {
                  generateBill();
                } else {
                  setActiveTab(t.id as any);
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#7C3AED] text-white shadow-md'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* MENU TAB */}
      {activeTab === 'menu' && (
        <div className="space-y-5">
          {/* Search & Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#94A3B8]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, cuisines, ingredients..."
                className="w-full rounded-2xl border border-[#A78BFA]/20 bg-[#131C2E] pl-10 pr-4 py-2.5 text-sm text-white outline-none focus:border-[#22D3EE]"
              />
            </div>
            <div className="flex gap-2">
              {(['ALL', 'VEG', 'NON_VEG'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDietFilter(d)}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${
                    dietFilter === d
                      ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                      : 'border-[#A78BFA]/20 bg-[#131C2E] text-[#94A3B8]'
                  }`}
                >
                  {d === 'ALL' ? 'All' : d === 'VEG' ? 'Veg' : 'Non-Veg'}
                </button>
              ))}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="rounded-xl border border-[#A78BFA]/20 bg-[#131C2E] px-3 py-2 text-xs text-white"
              >
                <option value="POPULAR">Popular</option>
                <option value="PRICE_ASC">Price: Low → High</option>
                <option value="PRICE_DESC">Price: High → Low</option>
              </select>
            </div>
          </div>

          {/* Categories */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setSelectedCat('ALL')}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                selectedCat === 'ALL' ? 'bg-[#22D3EE] text-[#0F172A]' : 'bg-[#131C2E] text-[#94A3B8]'
              }`}
            >
              All Categories
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCat(c.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  selectedCat === c.id ? 'bg-[#22D3EE] text-[#0F172A]' : 'bg-[#131C2E] text-[#94A3B8]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* AI Recommendations */}
          {recommendations.length > 0 && (
            <div className="bento-card rounded-2xl p-4">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5" />
                Chef &amp; AI Recommended Pairings
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {recommendations.map((rec) => (
                  <button
                    key={rec.id}
                    onClick={() => addToCart(rec)}
                    className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14]/80 p-2.5 text-left hover:border-[#22D3EE] transition cursor-pointer"
                  >
                    <div className="truncate text-xs font-semibold text-white">{rec.name}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="font-mono-num text-[#22D3EE]">{sym}{rec.effectivePrice ?? rec.price}</span>
                      <span className="text-[#A78BFA]">+ Add</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Menu Cards */}
          {filteredItems.length === 0 ? (
            <div className="bento-card rounded-3xl p-10 text-center text-sm text-[#94A3B8]">
              No menu items available yet. Ask the restaurant manager or owner to add dishes in Menu Management.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className={`bento-card rounded-3xl overflow-hidden flex flex-col justify-between ${
                    !item.isAvailable ? 'opacity-55 grayscale' : ''
                  }`}
                >
                  <div>
                    <div className="relative h-40 w-full bg-gradient-to-br from-[#7C3AED]/30 via-[#0F172A] to-[#22D3EE]/25">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs font-subheading text-[#A78BFA]">
                          {item.category.name}
                        </div>
                      )}
                      <span
                        className={`absolute top-3 left-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          item.dietaryType === 'VEG' || item.dietaryType === 'VEGAN'
                            ? 'bg-emerald-500/90 text-white'
                            : 'bg-red-500/90 text-white'
                        }`}
                      >
                        {item.dietaryType}
                      </span>
                      {item.isSpecialOffer && (
                        <span className="absolute top-3 right-3 rounded-full bg-[#22D3EE] px-2.5 py-0.5 text-[10px] font-bold text-[#0F172A]">
                          SPECIAL OFFER
                        </span>
                      )}
                    </div>

                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-subheading text-base font-bold text-white">{item.name}</h3>
                        <div className="text-right font-mono-num">
                          <span className="text-sm font-bold text-[#22D3EE]">
                            {sym}{item.effectivePrice.toFixed(2)}
                          </span>
                          {item.isSpecialOffer && item.offerPrice != null && (
                            <span className="block text-[11px] text-[#94A3B8] line-through">
                              {sym}{item.price.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[#94A3B8]">{item.description}</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[#94A3B8]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#A78BFA]" />
                          {item.prepTimeMinutes}m
                        </span>
                        {item.spicyLevel > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-400">
                            <Flame className="h-3 w-3" />
                            {'Spicy '.repeat(1)}({item.spicyLevel}/3)
                          </span>
                        )}
                        {item.allergensList.length > 0 && (
                          <span className="text-amber-300/80">Allergens: {item.allergensList.join(', ')}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#A78BFA]/10 px-4 py-3">
                    <button
                      onClick={() => {
                        setInspectItem(item);
                        setModalCustoms([]);
                        setModalNote('');
                      }}
                      className="text-xs font-medium text-[#A78BFA] hover:underline cursor-pointer"
                    >
                      Details &amp; Customize
                    </button>
                    <button
                      disabled={!item.isAvailable}
                      onClick={() =>
                        item.customizations.length > 0
                          ? (setInspectItem(item), setModalCustoms([]), setModalNote(''))
                          : addToCart(item)
                      }
                      className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:bg-slate-700 disabled:text-slate-400 cursor-pointer"
                    >
                      {item.isAvailable ? '+ Add' : 'Unavailable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LIVE ORDERS TAB */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Live Order Tracking</h2>
              <p className="text-xs text-[#94A3B8]">All orders placed at {table?.label} are included in your session bill.</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab('menu')}
                className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                + Add More Items
              </button>
              {orders.length > 0 && (
                <button
                  onClick={generateBill}
                  className="rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/15 px-4 py-2 text-xs font-semibold text-[#22D3EE] cursor-pointer"
                >
                  View &amp; Pay Bill
                </button>
              )}
            </div>
          </div>

          {orders.length === 0 ? (
            <div className="bento-card rounded-3xl p-8 text-center text-sm text-[#94A3B8]">
              No orders placed yet. Browse the menu to place your first order!
            </div>
          ) : (
            orders.map((ord: any) => (
              <div key={ord.id} className="bento-card rounded-3xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-num text-sm font-bold text-[#22D3EE]">{ord.orderNumber}</span>
                    <span className="ml-2 text-xs text-[#94A3B8]">by {ord.guestLabel}</span>
                  </div>
                  <span className="rounded-full bg-[#7C3AED]/25 px-3 py-1 text-xs font-bold text-[#EDE9FE]">
                    {ord.status}
                  </span>
                </div>
                <div className="divide-y divide-[#A78BFA]/10">
                  {ord.items.map((oi: any) => (
                    <div key={oi.id} className="flex items-center justify-between py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{oi.quantity}× {oi.itemName}</span>
                        <span className="ml-2 rounded bg-[#0B0F14] px-2 py-0.5 text-[10px] text-[#22D3EE]">
                          {oi.status}
                        </span>
                      </div>
                      <span className="font-mono-num text-[#EDE9FE]">{sym}{oi.lineTotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between border-t border-[#A78BFA]/15 pt-2 text-xs font-semibold">
                  <span className="text-[#94A3B8]">Order Total (incl. tax &amp; service)</span>
                  <span className="font-mono-num text-[#22D3EE]">{sym}{ord.totalAmount.toFixed(2)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SERVICES, COMMENTS & FEEDBACK TAB */}
      {activeTab === 'services' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="bento-card rounded-3xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Quick Table Services</h2>
            <textarea
              value={serviceMessage}
              onChange={(e) => setServiceMessage(e.target.value)}
              rows={2}
              placeholder="Optional note (e.g. cold water, extra napkins, spice level issue)..."
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] p-3 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { code: 'CALL_WAITER', label: 'Call Waiter' },
                { code: 'WATER', label: 'Request Water' },
                { code: 'CUTLERY', label: 'Request Cutlery' },
                { code: 'EXTRA_PLATES', label: 'Extra Plates' },
                { code: 'TABLE_CLEANING', label: 'Clean Table' },
                { code: 'REQUEST_BILL', label: 'Request Bill' },
                { code: 'REQUEST_MANAGER', label: 'Request Manager' },
                { code: 'FOOD_ISSUE', label: 'Report Food Issue' },
              ].map((btn) => (
                <button
                  key={btn.code}
                  onClick={() => submitServiceRequest(btn.code)}
                  className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14]/80 px-3 py-2.5 text-xs font-semibold text-[#EDE9FE] hover:border-[#22D3EE] hover:text-[#22D3EE] transition cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {sessionData?.serviceRequests?.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-semibold text-[#94A3B8]">Active Service Requests</h3>
                {sessionData.serviceRequests.map((req: any) => (
                  <div key={req.id} className="flex items-center justify-between rounded-xl bg-[#0B0F14]/80 px-3 py-2 text-xs">
                    <span className="text-white">{req.category.replace(/_/g, ' ')}</span>
                    <span className="font-mono-num text-[11px] text-[#22D3EE]">{req.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-5">
            {/* Live Comment / Staff Chat Section */}
            <div className="bento-card rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquare className="h-4 w-4 text-[#22D3EE]" />
                Table Comment &amp; Staff Chat
              </div>
              <div className="max-h-52 space-y-2 overflow-y-auto rounded-2xl bg-[#0B0F14]/80 p-3">
                {(sessionData?.serviceMessages || []).length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">Send a comment or question directly to your waiter or manager.</p>
                ) : (
                  sessionData.serviceMessages.map((m: any) => (
                    <div
                      key={m.id}
                      className={`rounded-xl px-3 py-2 text-xs ${
                        m.senderRole === 'CUSTOMER'
                          ? 'ml-6 bg-[#7C3AED]/25 text-white'
                          : 'mr-6 bg-[#22D3EE]/15 text-[#EDE9FE]'
                      }`}
                    >
                      <div className="text-[10px] font-semibold text-[#A78BFA]">
                        {m.senderName} ({m.senderRole})
                      </div>
                      <div>{m.body}</div>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendChatMessage} className="flex gap-2">
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Write a comment or request..."
                  className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-semibold text-[#0F172A] cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </form>
            </div>

            {/* Dining Feedback */}
            <form onSubmit={submitFeedback} className="bento-card rounded-3xl p-5 space-y-3">
              <h3 className="font-subheading text-sm font-bold text-white">Submit Dining Feedback</h3>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={star}
                    onClick={() => setRating(star)}
                    className="cursor-pointer"
                  >
                    <Star
                      className={`h-5 w-5 ${star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                rows={2}
                placeholder="Share your experience with the food and service..."
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] p-3 text-xs text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Submit Review
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BILL & SPLIT PAYMENT TAB */}
      {activeTab === 'bill' && (
        <div className="bento-card rounded-3xl p-6 space-y-5">
          {!activeBill ? (
            <div className="text-center py-6 space-y-3">
              <p className="text-sm text-[#94A3B8]">No bill generated yet.</p>
              {orders.length > 0 && (
                <button
                  onClick={generateBill}
                  className="rounded-xl bg-[#7C3AED] px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Generate Consolidated Bill
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A78BFA]/15 pb-4">
                <div>
                  <span className="font-mono-num text-xs text-[#22D3EE]">{activeBill.billNumber}</span>
                  <h2 className="font-display text-xl font-bold text-white">Consolidated Table Invoice</h2>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    activeBill.status === 'PAID'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {activeBill.status}
                </span>
              </div>

              <div className="divide-y divide-[#A78BFA]/10">
                {activeBill.items.map((bi: any) => (
                  <label key={bi.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      {splitMode === 'BY_ITEMS' && !bi.isPaid && (
                        <input
                          type="checkbox"
                          checked={selectedBillItemIds.includes(bi.id)}
                          onChange={(e) =>
                            setSelectedBillItemIds((prev) =>
                              e.target.checked ? [...prev, bi.id] : prev.filter((id) => id !== bi.id)
                            )
                          }
                        />
                      )}
                      <span className={bi.isPaid ? 'line-through text-[#94A3B8]' : 'text-white'}>
                        {bi.quantity}× {bi.description}
                      </span>
                      {bi.isPaid && <span className="text-[10px] text-emerald-400">(Paid by {bi.paidByLabel})</span>}
                    </div>
                    <span className="font-mono-num text-[#EDE9FE]">{sym}{bi.lineTotal.toFixed(2)}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-1 rounded-2xl bg-[#0B0F14]/80 p-4 text-xs">
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{sym}{activeBill.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Tax / GST</span>
                  <span className="font-mono-num">{sym}{activeBill.taxAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Service Charge</span>
                  <span className="font-mono-num">{sym}{activeBill.serviceCharge.toFixed(2)}</span>
                </div>
                {activeBill.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discounts</span>
                    <span className="font-mono-num">-{sym}{activeBill.discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#A78BFA]/15 pt-2 text-sm font-bold text-white">
                  <span>Total</span>
                  <span className="font-mono-num text-[#22D3EE]">{sym}{activeBill.totalAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs font-semibold text-emerald-300">
                  <span>Paid So Far</span>
                  <span className="font-mono-num">{sym}{activeBill.paidAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs font-semibold text-amber-300">
                  <span>Remaining Balance</span>
                  <span className="font-mono-num">{sym}{remainingBalance.toFixed(2)}</span>
                </div>
              </div>

              {activeBill.status !== 'PAID' ? (
                <div className="space-y-4 border-t border-[#A78BFA]/15 pt-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: 'FULL', label: 'Pay Full' },
                        { id: 'EQUAL', label: 'Split Equally' },
                        { id: 'BY_ITEMS', label: 'By Items' },
                        { id: 'CUSTOM', label: 'Custom Amount' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setSplitMode(m.id)}
                        className={`rounded-xl py-2 text-xs font-semibold border cursor-pointer ${
                          splitMode === m.id
                            ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                            : 'border-[#A78BFA]/20 text-[#94A3B8]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {splitMode === 'EQUAL' && (
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-[#94A3B8]">Split between guests:</span>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={splitPeople}
                        onChange={(e) => setSplitPeople(Number(e.target.value))}
                        className="w-20 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-1.5 font-mono-num text-white"
                      />
                    </div>
                  )}

                  {splitMode === 'CUSTOM' && (
                    <input
                      type="number"
                      min={1}
                      max={remainingBalance}
                      step="0.01"
                      value={customPayAmount}
                      onChange={(e) => setCustomPayAmount(e.target.value)}
                      placeholder={`Enter amount up to ${remainingBalance}`}
                      className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-2.5 text-sm font-mono-num text-white"
                    />
                  )}

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(['UPI', 'RAZORPAY', 'CARD', 'CASH'] as const).map((pm) => (
                      <button
                        key={pm}
                        onClick={() => setPayMethod(pm)}
                        className={`rounded-xl py-2 text-xs font-semibold border cursor-pointer ${
                          payMethod === pm
                            ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                            : 'border-[#A78BFA]/20 text-[#94A3B8]'
                        }`}
                      >
                        {pm}
                      </button>
                    ))}
                  </div>

                  <button
                    disabled={paying || computedPayAmount <= 0}
                    onClick={payBill}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3.5 text-sm font-bold text-white shadow-lg disabled:opacity-50 cursor-pointer"
                  >
                    <CreditCard className="h-4 w-4" />
                    {paying
                      ? 'Verifying Payment...'
                      : `Pay ${sym}${computedPayAmount.toFixed(2)} via ${payMethod}`}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  Bill settled in full! Staff will clear your table shortly.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Dish Customization Modal */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="bento-card w-full max-w-md rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-xl font-bold text-white">{inspectItem.name}</h3>
                <p className="font-mono-num text-sm text-[#22D3EE]">{sym}{inspectItem.effectivePrice.toFixed(2)}</p>
              </div>
              <button onClick={() => setInspectItem(null)} className="text-[#94A3B8] hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#94A3B8]">{inspectItem.description}</p>
            {inspectItem.ingredientsText && (
              <p className="text-[11px] text-[#EDE9FE]">Ingredients: {inspectItem.ingredientsText}</p>
            )}
            {inspectItem.customizations.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-white">Customizations &amp; Add-ons</div>
                {inspectItem.customizations.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex items-center justify-between rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={modalCustoms.includes(opt.id)}
                        onChange={(e) =>
                          setModalCustoms((prev) =>
                            e.target.checked ? [...prev, opt.id] : prev.filter((id) => id !== opt.id)
                          )
                        }
                      />
                      <span className="text-white">{opt.groupName}: {opt.optionName}</span>
                    </span>
                    <span className="font-mono-num text-[#22D3EE]">+{sym}{opt.priceDelta.toFixed(2)}</span>
                  </label>
                ))}
              </div>
            )}
            <input
              value={modalNote}
              onChange={(e) => setModalNote(e.target.value)}
              placeholder="Special kitchen note (e.g. less oil, extra spicy)..."
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white"
            />
            <button
              disabled={!inspectItem.isAvailable}
              onClick={() => {
                addToCart(inspectItem, modalCustoms, modalNote);
                setInspectItem(null);
              }}
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3 text-xs font-bold text-white cursor-pointer"
            >
              Add Customized Dish to Cart
            </button>
          </div>
        </div>
      )}

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="h-full w-full max-w-md overflow-y-auto bg-[#0F172A] border-l border-[#A78BFA]/20 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">Your Table Cart</h3>
              <button onClick={() => setCartOpen(false)} className="text-[#94A3B8] hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="divide-y divide-[#A78BFA]/15">
              {cart.map((c) => (
                <div key={c.key} className="py-3 flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">{c.menuItem.name}</div>
                    {c.customizationLabels.length > 0 && (
                      <div className="text-[11px] text-[#A78BFA]">{c.customizationLabels.join(', ')}</div>
                    )}
                    {c.specialNote && <div className="text-[11px] text-[#94A3B8]">Note: {c.specialNote}</div>}
                    <div className="mt-1 font-mono-num text-xs text-[#22D3EE]">
                      {sym}{((c.menuItem.effectivePrice + c.customizationDelta) * c.quantity).toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => updateCartQty(c.key, -1)}
                      className="rounded-lg bg-[#131C2E] p-1.5 text-white cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono-num text-xs font-bold text-white">{c.quantity}</span>
                    <button
                      onClick={() => updateCartQty(c.key, 1)}
                      className="rounded-lg bg-[#131C2E] p-1.5 text-white cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 border-t border-[#A78BFA]/15 pt-4">
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="Coupon code (optional)"
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white uppercase"
              />
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone for loyalty points (optional)"
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white"
              />
              <textarea
                value={orderInstructions}
                onChange={(e) => setOrderInstructions(e.target.value)}
                rows={2}
                placeholder="Order-wide kitchen instructions..."
                className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] p-3 text-xs text-white"
              />
              <div className="flex justify-between text-sm font-bold text-white">
                <span>Estimated Subtotal</span>
                <span className="font-mono-num text-[#22D3EE]">{sym}{cartSubtotal.toFixed(2)}</span>
              </div>
              <button
                disabled={placingOrder || cart.length === 0}
                onClick={placeOrder}
                className="w-full rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3.5 text-sm font-bold text-white shadow-lg disabled:opacity-50 cursor-pointer"
              >
                {placingOrder ? 'Sending to Kitchen...' : 'Confirm & Place Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

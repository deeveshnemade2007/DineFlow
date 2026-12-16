import { useEffect, useState } from 'react';
import { BrainCircuit, Plus, Send, Sparkles, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';

export function OwnerModulesPanel({
  section,
  sym,
  onSettingsSaved,
}: {
  section: string;
  sym: string;
  onSettingsSaved: () => Promise<void>;
}) {
  const [data, setData] = useState<any>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Forms
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('g');
  const [ingStock, setIngStock] = useState(500);
  const [ingThreshold, setIngThreshold] = useState(100);
  const [ingCost, setIngCost] = useState(0.5);

  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffRole, setStaffRole] = useState<'MANAGER' | 'CHEF' | 'WAITER'>('WAITER');
  const [staffDesignation, setStaffDesignation] = useState('Floor Associate');

  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [couponVal, setCouponVal] = useState(10);

  const [expCat, setExpCat] = useState('INGREDIENTS');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState(0);

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<any>(null);

  const [reviewReply, setReviewReply] = useState<Record<string, string>>({});
  const [settingsForm, setSettingsForm] = useState<any>({});

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const loadSection = async () => {
    if (section === 'reservations') {
      const r = await apiRequest('/operations/reservations');
      setData(r);
    } else if (section === 'staff') {
      const r = await apiRequest('/operations/staff');
      setData(r);
    } else if (section === 'inventory') {
      const r = await apiRequest('/inventory');
      setData(r);
    } else if (section === 'billing') {
      const r = await apiRequest('/billing');
      setData(r);
    } else if (section === 'customers') {
      const r = await apiRequest('/operations/customers');
      setData(r);
    } else if (section === 'feedback') {
      const r = await apiRequest('/operations/reviews');
      setData(r);
    } else if (section === 'coupons') {
      const r = await apiRequest('/operations/coupons');
      setData(r);
    } else if (section === 'analytics') {
      const r = await apiRequest('/analytics/ai-insights');
      setData(r);
    } else if (section === 'expenses') {
      const r = await apiRequest('/operations/expenses');
      setData(r);
    } else if (section === 'settings') {
      const r = await apiRequest<{ restaurant: any }>('/operations/settings');
      setData(r);
      setSettingsForm(r.restaurant || {});
    }
  };

  useEffect(() => {
    loadSection().catch(() => {});
  }, [section]);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSettingsForm((prev: any) => ({ ...prev, logoUrl: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-4 py-2.5 text-xs font-semibold text-[#22D3EE]">
          {statusMsg}
        </div>
      )}

      {/* RESERVATIONS */}
      {section === 'reservations' && (
        <div className="bento-card rounded-3xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Reservations Management</h2>
          {!(data.reservations || []).length ? (
            <p className="text-xs text-[#94A3B8]">No table reservations recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.reservations.map((r: any) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0B0F14]/80 p-4 text-xs">
                  <div>
                    <div className="font-semibold text-white">
                      {r.customerName} ({r.guestCount} guests) •{' '}
                      <span className="font-mono-num text-[#22D3EE]">{r.bookingCode}</span>
                    </div>
                    <div className="text-[#94A3B8]">
                      {new Date(r.reservedAt).toLocaleString()} • {r.customerPhone} • Table: {r.table?.label || 'Unassigned'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {['CONFIRMED', 'SEATED', 'NO_SHOW', 'REJECTED'].map((st) => (
                      <button
                        key={st}
                        onClick={async () => {
                          await apiRequest(`/operations/reservations/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: st }),
                          });
                          await loadSection();
                          flash(`Reservation ${r.bookingCode} -> ${st}`);
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          r.status === st ? 'bg-[#7C3AED] text-white' : 'bg-[#131C2E] text-[#94A3B8]'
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

      {/* STAFF */}
      {section === 'staff' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/operations/staff', {
                method: 'POST',
                body: JSON.stringify({
                  name: staffName,
                  email: staffEmail,
                  password: staffPass,
                  roleName: staffRole,
                  designation: staffDesignation,
                }),
              });
              setStaffName('');
              setStaffEmail('');
              setStaffPass('');
              await loadSection();
              flash('Staff member registered');
            }}
            className="bento-card rounded-3xl p-5 space-y-3"
          >
            <h3 className="font-subheading text-base font-bold text-white">Add Staff Member</h3>
            <input required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Full Name" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            <input required type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="Staff Email" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            <input required type="password" minLength={6} value={staffPass} onChange={(e) => setStaffPass(e.target.value)} placeholder="Password (min 6)" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as any)} className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
              <option value="WAITER">Waiter / Service</option>
              <option value="CHEF">Chef / Kitchen</option>
              <option value="MANAGER">Restaurant Manager</option>
            </select>
            <input required value={staffDesignation} onChange={(e) => setStaffDesignation(e.target.value)} placeholder="Designation" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            <button type="submit" className="w-full rounded-xl bg-[#7C3AED] py-2.5 text-xs font-bold text-white cursor-pointer">
              Register Staff
            </button>
          </form>

          <div className="bento-card rounded-3xl p-5 lg:col-span-2 space-y-3">
            <h3 className="font-subheading text-base font-bold text-white">Team Roster &amp; Attendance</h3>
            {!(data.staff || []).length ? (
              <p className="text-xs text-[#94A3B8]">No staff added yet. Register waiters, chefs, or managers.</p>
            ) : (
              <div className="space-y-2.5">
                {data.staff.map((sp: any) => (
                  <div key={sp.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0B0F14]/80 p-3.5 text-xs">
                    <div>
                      <div className="font-semibold text-white">
                        {sp.user.name} <span className="font-mono-num text-[#22D3EE]">({sp.user.roleName})</span>
                      </div>
                      <div className="text-[#94A3B8]">{sp.designation} • {sp.user.email} • {sp.employeeCode}</div>
                    </div>
                    <div className="flex gap-1.5">
                      {(['ON_DUTY', 'BREAK', 'OFF_DUTY'] as const).map((att) => (
                        <button
                          key={att}
                          onClick={async () => {
                            await apiRequest(`/operations/staff/${sp.id}/attendance`, {
                              method: 'PATCH',
                              body: JSON.stringify({ attendanceStatus: att }),
                            });
                            await loadSection();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                            sp.attendanceStatus === att ? 'bg-[#22D3EE] text-[#0F172A]' : 'bg-[#131C2E] text-[#94A3B8]'
                          }`}
                        >
                          {att}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* INVENTORY */}
      {section === 'inventory' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/inventory/ingredients', {
                method: 'POST',
                body: JSON.stringify({
                  name: ingName,
                  unit: ingUnit,
                  currentStock: Number(ingStock),
                  minThreshold: Number(ingThreshold),
                  costPerUnit: Number(ingCost),
                }),
              });
              setIngName('');
              await loadSection();
              flash('Ingredient added to inventory');
            }}
            className="bento-card rounded-3xl p-5 space-y-3"
          >
            <h3 className="font-subheading text-base font-bold text-white">Add Ingredient</h3>
            <input required value={ingName} onChange={(e) => setIngName(e.target.value)} placeholder="Ingredient (e.g. Paneer)" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            <div className="grid grid-cols-2 gap-2">
              <input required value={ingUnit} onChange={(e) => setIngUnit(e.target.value)} placeholder="Unit (g, kg, ml)" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <input type="number" step="0.01" value={ingCost} onChange={(e) => setIngCost(Number(e.target.value))} placeholder="Cost / Unit" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" value={ingStock} onChange={(e) => setIngStock(Number(e.target.value))} placeholder="Current Stock" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <input type="number" value={ingThreshold} onChange={(e) => setIngThreshold(Number(e.target.value))} placeholder="Min Threshold" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-[#7C3AED] py-2.5 text-xs font-bold text-white cursor-pointer">
              Add Ingredient
            </button>
          </form>

          <div className="bento-card rounded-3xl p-5 lg:col-span-2 space-y-3">
            <h3 className="font-subheading text-base font-bold text-white">Live Stock &amp; Recipe Ingredients</h3>
            {!(data.ingredients || []).length ? (
              <p className="text-xs text-[#94A3B8]">No ingredients tracked yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.ingredients.map((ing: any) => {
                  const isLow = ing.currentStock <= ing.minThreshold;
                  return (
                    <div key={ing.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0B0F14]/80 p-3.5 text-xs">
                      <div>
                        <div className="font-semibold text-white">
                          {ing.name}{' '}
                          {isLow && <span className="ml-1 rounded bg-red-500/20 px-2 py-0.5 text-[10px] text-red-300">LOW STOCK</span>}
                        </div>
                        <div className="font-mono-num text-[#94A3B8]">
                          {ing.currentStock.toFixed(1)} {ing.unit} • Min: {ing.minThreshold} {ing.unit} • {sym}{ing.costPerUnit}/{ing.unit}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={async () => {
                            await apiRequest(`/inventory/ingredients/${ing.id}/adjust`, {
                              method: 'POST',
                              body: JSON.stringify({ type: 'PURCHASE', quantityDelta: 100, reason: 'Quick restock +100' }),
                            });
                            await loadSection();
                            flash(`Restocked ${ing.name}`);
                          }}
                          className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                        >
                          +100 Purchase
                        </button>
                        <button
                          onClick={async () => {
                            await apiRequest(`/inventory/ingredients/${ing.id}/adjust`, {
                              method: 'POST',
                              body: JSON.stringify({ type: 'WASTAGE', quantityDelta: -10, reason: 'Spoilage/Wastage' }),
                            });
                            await loadSection();
                          }}
                          className="rounded-lg bg-red-500/15 px-2.5 py-1 text-[11px] font-semibold text-red-300 cursor-pointer"
                        >
                          -10 Wastage
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BILLING & PAYMENTS */}
      {section === 'billing' && (
        <div className="bento-card rounded-3xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Invoices &amp; Payment History</h2>
          {!(data.bills || []).length ? (
            <p className="text-xs text-[#94A3B8]">No bills generated yet.</p>
          ) : (
            <div className="space-y-3">
              {data.bills.map((b: any) => (
                <div key={b.id} className="rounded-2xl bg-[#0B0F14]/80 p-4 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-num font-bold text-[#22D3EE]">
                      {b.billNumber} • {b.tableSession?.table?.label}
                    </div>
                    <div className="text-[#94A3B8]">
                      Total: {sym}{b.totalAmount.toFixed(2)} • Paid: {sym}{b.paidAmount.toFixed(2)} • Payments: {b.payments.length}
                    </div>
                  </div>
                  <span className={`rounded-full px-3 py-1 font-bold ${b.status === 'PAID' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                    {b.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CUSTOMERS & LOYALTY */}
      {section === 'customers' && (
        <div className="bento-card rounded-3xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Customer Loyalty &amp; Visit History</h2>
          {!(data.customers || []).length ? (
            <p className="text-xs text-[#94A3B8]">Customer profiles appear automatically when guests share phone numbers for orders or loyalty rewards.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {data.customers.map((c: any) => (
                <div key={c.id} className="rounded-2xl bg-[#0B0F14]/80 p-4 text-xs">
                  <div className="flex justify-between font-semibold text-white">
                    <span>{c.name || c.phone}</span>
                    <span className="rounded bg-[#7C3AED]/25 px-2 py-0.5 text-[#A78BFA]">{c.membershipTier}</span>
                  </div>
                  <div className="mt-1 font-mono-num text-[#94A3B8]">
                    Points: {c.loyaltyPoints} • Visits: {c.totalVisits} • Spent: {sym}{c.totalSpent.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FEEDBACK */}
      {section === 'feedback' && (
        <div className="bento-card rounded-3xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Guest Reviews &amp; Complaints</h2>
          {!(data.reviews || []).length ? (
            <p className="text-xs text-[#94A3B8]">No customer reviews submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {data.reviews.map((rev: any) => (
                <div key={rev.id} className="rounded-2xl bg-[#0B0F14]/80 p-4 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="font-semibold text-white">{rev.customerName}</span>
                    <span className="font-mono-num text-amber-400">{rev.rating} / 5 ★</span>
                  </div>
                  {rev.comment && <p className="text-[#EDE9FE]">{rev.comment}</p>}
                  {rev.staffResponse ? (
                    <div className="rounded-xl bg-[#131C2E] p-2.5 text-[#22D3EE]">Response: {rev.staffResponse}</div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        value={reviewReply[rev.id] || ''}
                        onChange={(e) => setReviewReply((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                        placeholder="Write management response..."
                        className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#131C2E] px-3 py-1.5 text-white"
                      />
                      <button
                        onClick={async () => {
                          await apiRequest(`/operations/reviews/${rev.id}/respond`, {
                            method: 'PATCH',
                            body: JSON.stringify({ staffResponse: reviewReply[rev.id] }),
                          });
                          await loadSection();
                        }}
                        className="rounded-xl bg-[#7C3AED] px-3 py-1.5 font-semibold text-white cursor-pointer"
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* OFFERS & COUPONS */}
      {section === 'coupons' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/operations/coupons', {
                method: 'POST',
                body: JSON.stringify({ code: couponCode, discountType: couponType, discountValue: Number(couponVal) }),
              });
              setCouponCode('');
              await loadSection();
              flash('Coupon created');
            }}
            className="bento-card rounded-3xl p-5 space-y-3"
          >
            <h3 className="font-subheading text-base font-bold text-white">Create Discount Coupon</h3>
            <input required value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} placeholder="Code (e.g. WELCOME15)" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white uppercase" />
            <div className="grid grid-cols-2 gap-2">
              <select value={couponType} onChange={(e) => setCouponType(e.target.value as any)} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
                <option value="PERCENT">Percent %</option>
                <option value="FLAT">Flat {sym}</option>
              </select>
              <input type="number" min={1} value={couponVal} onChange={(e) => setCouponVal(Number(e.target.value))} className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-[#7C3AED] py-2.5 text-xs font-bold text-white cursor-pointer">
              Create Offer
            </button>
          </form>

          <div className="bento-card rounded-3xl p-5 lg:col-span-2 space-y-3">
            <h3 className="font-subheading text-base font-bold text-white">Active Campaigns &amp; Coupons</h3>
            {!(data.coupons || []).length ? (
              <p className="text-xs text-[#94A3B8]">No discount coupons created yet.</p>
            ) : (
              <div className="space-y-2">
                {data.coupons.map((cp: any) => (
                  <div key={cp.id} className="flex items-center justify-between rounded-2xl bg-[#0B0F14]/80 p-3.5 text-xs">
                    <div>
                      <span className="font-mono-num font-bold text-[#22D3EE]">{cp.code}</span>
                      <span className="ml-2 text-[#EDE9FE]">
                        {cp.discountType === 'PERCENT' ? `${cp.discountValue}% OFF` : `${sym}${cp.discountValue} OFF`}
                      </span>
                      <span className="ml-2 text-[#94A3B8]">• Used {cp.usedCount}x</span>
                    </div>
                    <button
                      onClick={async () => {
                        await apiRequest(`/operations/coupons/${cp.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !cp.isActive }),
                        });
                        await loadSection();
                      }}
                      className={`rounded-lg px-3 py-1 font-semibold cursor-pointer ${cp.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}
                    >
                      {cp.isActive ? 'Active' : 'Paused'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI ANALYTICS & FORECASTING */}
      {section === 'analytics' && (
        <div className="space-y-5">
          <div className="bento-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#22D3EE]">
              <BrainCircuit className="h-5 w-5" />
              AI Report Q&amp;A (Grounded Strictly in Live Database Records)
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiRequest('/analytics/ai-ask', {
                  method: 'POST',
                  body: JSON.stringify({ question: aiQuestion }),
                });
                setAiAnswer(res);
              }}
              className="flex gap-2"
            >
              <input
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask: What were my top five dishes this week? / Which ingredients need restocking?"
                className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-2.5 text-xs text-white"
              />
              <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-4 py-2.5 text-xs font-semibold text-white cursor-pointer">
                <Send className="h-3.5 w-3.5" />
                Ask AI
              </button>
            </form>
            {aiAnswer && (
              <div className="rounded-2xl border border-[#22D3EE]/30 bg-[#0B0F14]/80 p-4 text-xs text-[#EDE9FE]">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#22D3EE]">
                  <Sparkles className="h-3.5 w-3.5" /> Verified Database Response
                </div>
                {aiAnswer.answer}
              </div>
            )}
          </div>

          <div className="bento-card rounded-3xl p-5 space-y-3">
            <div className="text-xs text-[#94A3B8]">{data.factsVsForecastNote}</div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl bg-[#0B0F14]/80 p-4 space-y-2">
                <h4 className="font-subheading text-sm font-bold text-white">Dish Demand Forecast</h4>
                {!(data.demandForecast || []).length ? (
                  <p className="text-xs text-[#94A3B8]">Add menu items and process orders to generate demand forecasts.</p>
                ) : (
                  data.demandForecast.slice(0, 6).map((f: any) => (
                    <div key={f.menuItemId} className="flex justify-between text-xs">
                      <span className="text-white">{f.name} <span className="text-[10px] text-[#A78BFA]">({f.trend})</span></span>
                      <span className="font-mono-num text-[#22D3EE]">7d Actual: {f.historicalLast7DaysQty} • Next Day Forecast: {f.predictedNextDayPrepQty}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-2xl bg-[#0B0F14]/80 p-4 space-y-2">
                <h4 className="font-subheading text-sm font-bold text-white">Smart Inventory Reorder</h4>
                {!(data.smartInventory || []).length ? (
                  <p className="text-xs text-[#94A3B8]">No tracked ingredients yet.</p>
                ) : (
                  data.smartInventory.slice(0, 6).map((si: any) => (
                    <div key={si.ingredientId} className="flex justify-between text-xs">
                      <span className="text-white">{si.name}</span>
                      <span className="font-mono-num text-amber-300">
                        Stock: {si.currentStock} {si.unit} • Reorder: +{si.recommendedReorderQty}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EXPENSES & PROFIT */}
      {section === 'expenses' && (
        <div className="space-y-5">
          {data.summary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Gross Revenue', val: data.summary.grossRevenue, color: 'text-white' },
                { label: 'Taxes Collected', val: data.summary.taxesCollected, color: 'text-[#A78BFA]' },
                { label: 'Operating + Food Cost', val: data.summary.operatingExpenses + data.summary.estimatedFoodCost, color: 'text-amber-300' },
                { label: 'Estimated Profit', val: data.summary.estimatedProfit, color: 'text-emerald-400' },
              ].map((m) => (
                <div key={m.label} className="bento-card rounded-2xl p-4">
                  <div className="text-xs text-[#94A3B8]">{m.label}</div>
                  <div className={`mt-1 font-mono-num text-xl font-bold ${m.color}`}>{sym}{Number(m.val).toFixed(2)}</div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/operations/expenses', {
                  method: 'POST',
                  body: JSON.stringify({ category: expCat, description: expDesc, amount: Number(expAmt) }),
                });
                setExpDesc('');
                setExpAmt(0);
                await loadSection();
                flash('Expense recorded');
              }}
              className="bento-card rounded-3xl p-5 space-y-3"
            >
              <h3 className="font-subheading text-base font-bold text-white">Record Expense</h3>
              <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white">
                {['INGREDIENTS', 'SALARIES', 'ELECTRICITY', 'WATER', 'RENT', 'MAINTENANCE', 'MARKETING', 'MISCELLANEOUS'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <input required type="number" min={1} step="0.01" value={expAmt || ''} onChange={(e) => setExpAmt(Number(e.target.value))} placeholder="Amount" className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white" />
              <button type="submit" className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-[#7C3AED] py-2.5 text-xs font-bold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Record Expense
              </button>
            </form>

            <div className="bento-card rounded-3xl p-5 lg:col-span-2 space-y-2.5">
              <h3 className="font-subheading text-base font-bold text-white">Expense Ledger</h3>
              {!(data.expenses || []).length ? (
                <p className="text-xs text-[#94A3B8]">No expenses logged yet.</p>
              ) : (
                data.expenses.map((ex: any) => (
                  <div key={ex.id} className="flex items-center justify-between rounded-2xl bg-[#0B0F14]/80 p-3 text-xs">
                    <div>
                      <span className="font-semibold text-white">{ex.description}</span>
                      <span className="ml-2 rounded bg-[#131C2E] px-2 py-0.5 text-[10px] text-[#A78BFA]">{ex.category}</span>
                    </div>
                    <span className="font-mono-num font-bold text-red-300">-{sym}{ex.amount.toFixed(2)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {section === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest('/operations/settings', {
              method: 'PATCH',
              body: JSON.stringify({
                name: settingsForm.name,
                tagline: settingsForm.tagline,
                logoUrl: settingsForm.logoUrl || null,
                currencySymbol: settingsForm.currencySymbol,
                taxRate: Number(settingsForm.taxRate),
                serviceChargeRate: Number(settingsForm.serviceChargeRate),
                gstNumber: settingsForm.gstNumber || null,
                paymentMode: settingsForm.paymentMode,
              }),
            });
            await onSettingsSaved();
            flash('Restaurant settings updated!');
          }}
          className="bento-card rounded-3xl p-6 space-y-4 max-w-2xl"
        >
          <h2 className="font-display text-xl font-bold text-white">Restaurant Branding, Logo &amp; Tax Settings</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input value={settingsForm.name || ''} onChange={(e) => setSettingsForm((p: any) => ({ ...p, name: e.target.value }))} placeholder="Restaurant Name" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
            <input value={settingsForm.tagline || ''} onChange={(e) => setSettingsForm((p: any) => ({ ...p, tagline: e.target.value }))} placeholder="Tagline" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
            <input value={settingsForm.currencySymbol || '₹'} onChange={(e) => setSettingsForm((p: any) => ({ ...p, currencySymbol: e.target.value }))} placeholder="Currency Symbol" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
            <input value={settingsForm.gstNumber || ''} onChange={(e) => setSettingsForm((p: any) => ({ ...p, gstNumber: e.target.value }))} placeholder="GST Number" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
            <input type="number" step="0.5" value={settingsForm.taxRate ?? 5} onChange={(e) => setSettingsForm((p: any) => ({ ...p, taxRate: e.target.value }))} placeholder="Tax / GST %" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
            <input type="number" step="0.5" value={settingsForm.serviceChargeRate ?? 5} onChange={(e) => setSettingsForm((p: any) => ({ ...p, serviceChargeRate: e.target.value }))} placeholder="Service Charge %" className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white" />
          </div>

          <div className="rounded-2xl border border-[#A78BFA]/20 bg-[#0B0F14]/80 p-4 space-y-2">
            <label className="block text-xs font-semibold text-[#22D3EE]">Custom Restaurant Logo Upload</label>
            <div className="flex flex-wrap items-center gap-3">
              {settingsForm.logoUrl && (
                <img src={settingsForm.logoUrl} alt="Preview" className="h-12 w-12 rounded-xl object-cover" />
              )}
              <label className="inline-flex items-center gap-2 rounded-xl border border-[#A78BFA]/30 bg-[#131C2E] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Upload PNG / SVG / JPG
                <input type="file" accept="image/*" onChange={handleLogoFile} className="hidden" />
              </label>
            </div>
          </div>

          <button type="submit" className="rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-6 py-3 text-xs font-bold text-white cursor-pointer">
            Save Restaurant Settings
          </button>
        </form>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, ClipboardList, MessageSquare, Send, Sparkles, Utensils } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { getSocket } from '../lib/socket';
import { useAuth } from '../context/AuthContext';

export function WaiterDashboardPage() {
  const { user } = useAuth();
  const [tables, setTables] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [selectedTable, setSelectedTable] = useState<any>(null);
  const [replyText, setReplyText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadWaiterDesk = useCallback(async () => {
    const [floorRes, reqRes] = await Promise.all([
      apiRequest<{ tables: any[] }>('/tables/floor-map'),
      apiRequest<{ requests: any[] }>('/service/requests'),
    ]);
    setTables(floorRes.tables);
    setRequests(reqRes.requests);
    if (selectedTable) {
      const updated = floorRes.tables.find((t) => t.id === selectedTable.id);
      if (updated) setSelectedTable(updated);
    }
  }, [selectedTable]);

  useEffect(() => {
    loadWaiterDesk().catch(() => {});
  }, [loadWaiterDesk]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => loadWaiterDesk().catch(() => {});
    const poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, 12000);
    socket.on('floor:updated', refresh);
    socket.on('floor:table-updated', refresh);
    socket.on('order:created', refresh);
    socket.on('order:updated', refresh);
    socket.on('service:created', refresh);
    socket.on('service:updated', refresh);
    socket.on('service:message', refresh);
    socket.on('payment:completed', refresh);
    return () => {
      clearInterval(poll);
      socket.off('floor:updated', refresh);
      socket.off('floor:table-updated', refresh);
      socket.off('order:created', refresh);
      socket.off('order:updated', refresh);
      socket.off('service:created', refresh);
      socket.off('service:updated', refresh);
      socket.off('service:message', refresh);
      socket.off('payment:completed', refresh);
    };
  }, [loadWaiterDesk]);

  const updateReqStatus = async (reqId: string, status: string) => {
    await apiRequest(`/service/requests/${reqId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadWaiterDesk();
  };

  const serveOrder = async (orderId: string) => {
    await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'SERVED' }),
    });
    await loadWaiterDesk();
  };

  const clearTable = async (tableId: string) => {
    setError(null);
    try {
      await apiRequest(`/tables/${tableId}/clear`, { method: 'POST' });
      setSelectedTable(null);
      await loadWaiterDesk();
    } catch (err: any) {
      setError(err.message || 'Cannot clear table yet');
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable?.activeSession || !replyText.trim()) return;
    await apiRequest('/service/staff/message', {
      method: 'POST',
      body: JSON.stringify({
        tableSessionId: selectedTable.activeSession.id,
        body: replyText.trim(),
      }),
    });
    setReplyText('');
    await loadWaiterDesk();
  };

  const sym = user?.restaurant?.currencySymbol || '₹';
  const activeTables = tables.filter((t) => t.occupancyStatus === 'OCCUPIED');
  const openRequests = requests.filter((r) => r.status !== 'COMPLETED');

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#A78BFA]/20 text-[#A78BFA]">
            <ClipboardList className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Waiter &amp; Service Desk</h1>
            <p className="text-xs text-[#94A3B8]">
              Live table assistance, ready-to-serve dishes, guest messages, and table clearing
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Incoming Service Requests */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bento-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-subheading text-base font-bold text-white flex items-center gap-2">
                <BellRing className="h-4 w-4 text-[#A855F7]" />
                Service Requests ({openRequests.length})
              </h2>
            </div>

            {openRequests.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-4">No pending service requests right now.</p>
            ) : (
              <div className="space-y-3">
                {openRequests.map((req) => (
                  <div key={req.id} className="rounded-2xl border border-[#A78BFA]/20 bg-[#0B0F14]/80 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-xs font-bold text-[#22D3EE]">
                        {req.table?.label} • {req.category.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full bg-[#7C3AED]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#EDE9FE]">
                        {req.status}
                      </span>
                    </div>
                    {req.message && <p className="text-xs text-[#EDE9FE]">{req.message}</p>}
                    <div className="flex gap-2">
                      {req.status === 'PENDING' || req.status === 'ASSIGNED' ? (
                        <button
                          onClick={() => updateReqStatus(req.id, 'ACCEPTED')}
                          className="flex-1 rounded-xl bg-[#7C3AED] py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Accept
                        </button>
                      ) : null}
                      {req.status === 'ACCEPTED' && (
                        <button
                          onClick={() => updateReqStatus(req.id, 'IN_PROGRESS')}
                          className="flex-1 rounded-xl bg-amber-500 py-1.5 text-xs font-semibold text-[#0F172A] cursor-pointer"
                        >
                          In Progress
                        </button>
                      )}
                      <button
                        onClick={() => updateReqStatus(req.id, 'COMPLETED')}
                        className="flex-1 rounded-xl bg-emerald-500/20 py-1.5 text-xs font-semibold text-emerald-300 cursor-pointer"
                      >
                        Mark Completed
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Tables & Order Serving */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bento-card rounded-3xl p-5 space-y-4">
            <h2 className="font-subheading text-base font-bold text-white flex items-center gap-2">
              <Utensils className="h-4 w-4 text-[#22D3EE]" />
              Active Occupied Tables ({activeTables.length})
            </h2>

            {activeTables.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-4">No active occupied tables at the moment.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeTables.map((t) => {
                  const readyOrders = (t.activeSession?.orders || []).filter((o: any) => o.status === 'READY');
                  const bill = t.activeSession?.bills?.[0];
                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTable(t)}
                      className={`rounded-2xl border p-4 cursor-pointer transition ${
                        selectedTable?.id === t.id
                          ? 'border-[#22D3EE] bg-[#22D3EE]/10'
                          : 'border-[#A78BFA]/20 bg-[#0B0F14]/80 hover:border-[#A78BFA]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-base font-bold text-white">{t.label}</span>
                        <span className="font-mono-num text-xs font-bold text-[#22D3EE]">
                          {sym}{t.currentOrderAmount.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#94A3B8]">
                        Prep: {t.prepStatus} • Bill: {bill ? bill.status : t.paymentStatus}
                      </div>

                      {readyOrders.length > 0 && (
                        <div className="mt-3 space-y-1.5">
                          {readyOrders.map((ro: any) => (
                            <button
                              key={ro.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                serveOrder(ro.id);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 text-xs font-bold text-[#0F172A] cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Serve Ready Order {ro.orderNumber}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          clearTable(t.id);
                        }}
                        className="mt-2.5 w-full rounded-xl border border-[#A78BFA]/30 py-1.5 text-xs font-semibold text-[#EDE9FE] hover:border-[#22D3EE] cursor-pointer"
                      >
                        Confirm Table Cleared
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedTable?.activeSession && (
            <div className="bento-card rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquare className="h-4 w-4 text-[#22D3EE]" />
                {selectedTable.label} Guest Chat &amp; Notes
              </div>
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl bg-[#0B0F14]/80 p-3">
                {(selectedTable.activeSession.serviceMessages || []).length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No guest messages in this session.</p>
                ) : (
                  selectedTable.activeSession.serviceMessages.map((m: any) => (
                    <div key={m.id} className="rounded-xl bg-[#131C2E] px-3 py-2 text-xs">
                      <span className="font-semibold text-[#22D3EE]">{m.senderName}: </span>
                      <span className="text-white">{m.body}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendReply} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${selectedTable.label}...`}
                  className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-semibold text-[#0F172A] cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Reply
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

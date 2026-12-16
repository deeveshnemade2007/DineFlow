import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Download,
  Grid2X2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { getSocket } from '../lib/socket';
import { ThreeFloorMap } from './ThreeFloorMap';
import { useAuth } from '../context/AuthContext';

function getTableColorClasses(t: any): { bg: string; border: string; badge: string; label: string } {
  if (t.serviceStatus === 'PENDING' || t.serviceStatus === 'IN_PROGRESS') {
    return {
      bg: 'bg-purple-500/20',
      border: 'border-purple-400',
      badge: 'bg-purple-500 text-white',
      label: 'Service Requested',
    };
  }
  if (t.paymentStatus === 'BILL_PENDING') {
    return {
      bg: 'bg-blue-500/20',
      border: 'border-blue-400',
      badge: 'bg-blue-500 text-white',
      label: 'Bill Pending',
    };
  }
  if (t.prepStatus === 'PREPARING' || t.prepStatus === 'NEW') {
    return {
      bg: 'bg-amber-500/20',
      border: 'border-amber-400',
      badge: 'bg-amber-500 text-[#0F172A]',
      label: 'Order Preparing',
    };
  }
  if (t.occupancyStatus === 'OCCUPIED') {
    return {
      bg: 'bg-red-500/20',
      border: 'border-red-400',
      badge: 'bg-red-500 text-white',
      label: 'Occupied',
    };
  }
  if (t.occupancyStatus === 'RESERVED') {
    return {
      bg: 'bg-slate-500/25',
      border: 'border-slate-400',
      badge: 'bg-slate-500 text-white',
      label: 'Reserved',
    };
  }
  return {
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-400/70',
    badge: 'bg-emerald-500 text-[#0F172A]',
    label: 'Available',
  };
}

export function InteractiveFloorMap() {
  const { user } = useAuth();
  const sym = user?.restaurant?.currencySymbol || '₹';

  const [floors, setFloors] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [waiters, setWaiters] = useState<any[]>([]);
  const [selectedFloorId, setSelectedFloorId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'2D' | '3D'>('2D');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [dragTableId, setDragTableId] = useState<string | null>(null);
  const [qrPreview, setQrPreview] = useState<{ dataUrl: string; targetUrl: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Table / Floor / Section inputs
  const [showAddTable, setShowAddTable] = useState(false);
  const [newTableNum, setNewTableNum] = useState('');
  const [newCapacity, setNewCapacity] = useState(4);
  const [newSectionId, setNewSectionId] = useState('');
  const [newFloorName, setNewFloorName] = useState('');
  const [newSectionName, setNewSectionName] = useState('');

  const loadFloor = useCallback(async () => {
    const data = await apiRequest<{
      floors: any[];
      sections: any[];
      tables: any[];
      waiters: any[];
    }>('/tables/floor-map');
    setFloors(data.floors);
    setSections(data.sections);
    setTables(data.tables);
    setWaiters(data.waiters);
    if (!selectedFloorId && data.floors[0]) {
      setSelectedFloorId(data.floors[0].id);
    }
  }, [selectedFloorId]);

  useEffect(() => {
    loadFloor().catch(() => {});
  }, [loadFloor]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => loadFloor().catch(() => {});
    const poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, 12000);
    socket.on('floor:updated', refresh);
    socket.on('floor:table-updated', refresh);
    socket.on('order:created', refresh);
    socket.on('order:updated', refresh);
    socket.on('service:created', refresh);
    socket.on('service:updated', refresh);
    socket.on('payment:completed', refresh);
    return () => {
      clearInterval(poll);
      socket.off('floor:updated', refresh);
      socket.off('floor:table-updated', refresh);
      socket.off('order:created', refresh);
      socket.off('order:updated', refresh);
      socket.off('service:created', refresh);
      socket.off('service:updated', refresh);
      socket.off('payment:completed', refresh);
    };
  }, [loadFloor]);

  const currentFloor = floors.find((f) => f.id === selectedFloorId) || floors[0];

  const visibleTables = useMemo(() => {
    return tables.filter((t) => {
      if (currentFloor && t.floorId !== currentFloor.id) return false;
      if (searchTerm && !t.label.toLowerCase().includes(searchTerm.toLowerCase())) return false;
      if (statusFilter !== 'ALL') {
        const meta = getTableColorClasses(t).label.toUpperCase().replace(/\s+/g, '_');
        if (meta !== statusFilter) return false;
      }
      return true;
    });
  }, [tables, currentFloor, searchTerm, statusFilter]);

  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;

  const handleGridDrop = async (cellX: number, cellY: number) => {
    if (!dragTableId) return;
    await apiRequest(`/tables/${dragTableId}`, {
      method: 'PATCH',
      body: JSON.stringify({ posX: cellX, posY: cellY }),
    });
    setDragTableId(null);
    await loadFloor();
  };

  const addTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/tables', {
        method: 'POST',
        body: JSON.stringify({
          floorId: currentFloor?.id,
          sectionId: newSectionId || undefined,
          tableNumber: newTableNum ? Number(newTableNum) : undefined,
          capacity: Number(newCapacity),
          posX: (visibleTables.length * 2) % 10,
          posY: Math.floor((visibleTables.length * 2) / 10) * 2,
        }),
      });
      setNewTableNum('');
      setShowAddTable(false);
      await loadFloor();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const addFloor = async () => {
    if (!newFloorName.trim()) return;
    await apiRequest('/tables/floors', {
      method: 'POST',
      body: JSON.stringify({ name: newFloorName.trim() }),
    });
    setNewFloorName('');
    await loadFloor();
  };

  const addSection = async () => {
    if (!newSectionName.trim() || !currentFloor) return;
    await apiRequest('/tables/sections', {
      method: 'POST',
      body: JSON.stringify({ floorId: currentFloor.id, name: newSectionName.trim() }),
    });
    setNewSectionName('');
    await loadFloor();
  };

  const updateTableField = async (tableId: string, patch: Record<string, unknown>) => {
    await apiRequest(`/tables/${tableId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await loadFloor();
  };

  const deleteTable = async (tableId: string) => {
    setError(null);
    try {
      await apiRequest(`/tables/${tableId}`, { method: 'DELETE' });
      setSelectedTableId(null);
      await loadFloor();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const loadQrPreview = async (tableId: string) => {
    const res = await apiRequest<{ dataUrl: string; targetUrl: string; label: string }>(
      `/tables/${tableId}/qr-image?origin=${encodeURIComponent(window.location.origin)}`
    );
    setQrPreview(res);
  };

  const regenerateQr = async (tableId: string) => {
    await apiRequest(`/tables/${tableId}/regenerate-qr`, { method: 'POST' });
    await loadFloor();
    await loadQrPreview(tableId);
  };

  const clearTable = async (tableId: string) => {
    setError(null);
    try {
      await apiRequest(`/tables/${tableId}/clear`, { method: 'POST' });
      await loadFloor();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const cols = currentFloor?.gridCols || 12;
  const rows = currentFloor?.gridRows || 12;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bento-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {floors.map((fl) => (
            <button
              key={fl.id}
              onClick={() => setSelectedFloorId(fl.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                currentFloor?.id === fl.id ? 'bg-[#7C3AED] text-white' : 'bg-[#0B0F14] text-[#94A3B8]'
              }`}
            >
              {fl.name}
            </button>
          ))}
          <div className="flex items-center gap-1">
            <input
              value={newFloorName}
              onChange={(e) => setNewFloorName(e.target.value)}
              placeholder="+ Floor"
              className="w-24 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-white"
            />
            {newFloorName && (
              <button onClick={addFloor} className="rounded-lg bg-[#22D3EE] px-2.5 py-1.5 text-xs font-bold text-[#0F172A] cursor-pointer">
                Add
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <input
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              placeholder="+ Section"
              className="w-24 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-white"
            />
            {newSectionName && (
              <button onClick={addSection} className="rounded-lg bg-[#A78BFA] px-2.5 py-1.5 text-xs font-bold text-[#0F172A] cursor-pointer">
                Add
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Find table..."
              className="w-36 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] pl-8 pr-3 py-1.5 text-xs text-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3 py-1.5 text-xs text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available (Green)</option>
            <option value="OCCUPIED">Occupied (Red)</option>
            <option value="ORDER_PREPARING">Preparing (Yellow)</option>
            <option value="BILL_PENDING">Bill Pending (Blue)</option>
            <option value="SERVICE_REQUESTED">Service Requested (Purple)</option>
            <option value="RESERVED">Reserved (Grey)</option>
          </select>

          <button
            onClick={() => setViewMode(viewMode === '2D' ? '3D' : '2D')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3 py-1.5 text-xs font-semibold text-[#22D3EE] cursor-pointer"
          >
            {viewMode === '2D' ? <Box className="h-3.5 w-3.5" /> : <Grid2X2 className="h-3.5 w-3.5" />}
            {viewMode === '2D' ? '3D View' : 'Square Grid'}
          </button>

          <button
            onClick={() => setShowAddTable(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Table + QR
          </button>
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap gap-3 text-[11px] text-[#94A3B8]">
        {[
          { color: 'bg-emerald-500', label: 'Green: Available' },
          { color: 'bg-red-500', label: 'Red: Occupied' },
          { color: 'bg-amber-500', label: 'Yellow: Order Preparing' },
          { color: 'bg-blue-500', label: 'Blue: Bill Pending' },
          { color: 'bg-purple-500', label: 'Purple: Service Requested' },
          { color: 'bg-slate-500', label: 'Grey: Reserved' },
        ].map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${l.color}`} />
            {l.label}
          </span>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Square Grid or 3D Floor */}
      {viewMode === '3D' ? (
        <ThreeFloorMap
          tables={visibleTables}
          selectedTableId={selectedTableId}
          onSelectTable={(id) => {
            setSelectedTableId(id);
            loadQrPreview(id).catch(() => {});
          }}
        />
      ) : (
        <div className="bento-card rounded-3xl p-4 overflow-x-auto">
          <div
            className="relative mx-auto aspect-square w-full max-w-[760px] rounded-2xl border border-[#A78BFA]/20 bg-[#080C17]"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            }}
          >
            {/* Grid drop cells */}
            {Array.from({ length: cols * rows }).map((_, idx) => {
              const cx = idx % cols;
              const cy = Math.floor(idx / cols);
              return (
                <div
                  key={`${cx}-${cy}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleGridDrop(cx, cy)}
                  className="border border-[#A78BFA]/[0.06] hover:bg-[#22D3EE]/[0.05] transition"
                />
              );
            })}

            {/* Positioned Square/Rect Tables */}
            {visibleTables.map((t) => {
              const styleMeta = getTableColorClasses(t);
              const waitMins = t.activeSession
                ? Math.max(0, Math.floor((Date.now() - new Date(t.activeSession.startedAt).getTime()) / 60000))
                : 0;
              return (
                <div
                  key={t.id}
                  draggable
                  onDragStart={() => setDragTableId(t.id)}
                  onClick={() => {
                    setSelectedTableId(t.id);
                    loadQrPreview(t.id).catch(() => {});
                  }}
                  style={{
                    gridColumnStart: Math.min(cols, t.posX + 1),
                    gridColumnEnd: `span ${t.widthUnits}`,
                    gridRowStart: Math.min(rows, t.posY + 1),
                    gridRowEnd: `span ${t.heightUnits}`,
                    position: 'absolute',
                    left: `${(t.posX / cols) * 100}%`,
                    top: `${(t.posY / rows) * 100}%`,
                    width: `${(t.widthUnits / cols) * 100}%`,
                    height: `${(t.heightUnits / rows) * 100}%`,
                  }}
                  className={`p-1.5 cursor-pointer transition`}
                >
                  <div
                    className={`h-full w-full ${
                      t.shape === 'ROUND' ? 'rounded-full' : 'rounded-2xl'
                    } border-2 ${styleMeta.border} ${styleMeta.bg} p-2 flex flex-col justify-between backdrop-blur-sm ${
                      selectedTableId === t.id ? 'ring-2 ring-[#22D3EE]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-num text-xs font-extrabold text-white">
                        T{t.tableNumber}
                      </span>
                      <span className="text-[10px] text-[#EDE9FE]/80">{t.capacity}p</span>
                    </div>
                    <div className="text-center">
                      <div className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${styleMeta.badge}`}>
                        {styleMeta.label}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num text-[#EDE9FE]">
                      <span>{t.currentOrderAmount > 0 ? `${sym}${t.currentOrderAmount.toFixed(0)}` : t.prepStatus}</span>
                      <span>{t.activeSession ? `${waitMins}m` : ''}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-center text-[11px] text-[#94A3B8]">
            Drag and drop any table tile onto any square cell to customize your restaurant layout in real time.
          </p>
        </div>
      )}

      {/* Selected Table Detailed Panel */}
      {selectedTable && (
        <div className="bento-card rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#A78BFA]/15 pb-4">
            <div>
              <h3 className="font-display text-xl font-bold text-white">
                {selectedTable.label} — Live Inspector
              </h3>
              <p className="text-xs text-[#94A3B8]">
                Occupancy: <strong className="text-white">{selectedTable.occupancyStatus}</strong> • Prep:{' '}
                <strong className="text-amber-300">{selectedTable.prepStatus}</strong> • Service:{' '}
                <strong className="text-purple-300">{selectedTable.serviceStatus}</strong> • Payment:{' '}
                <strong className="text-blue-300">{selectedTable.paymentStatus}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => clearTable(selectedTable.id)}
                className="rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 cursor-pointer"
              >
                Clear Table
              </button>
              <button
                onClick={() => deleteTable(selectedTable.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Table
              </button>
              <button onClick={() => setSelectedTableId(null)} className="text-[#94A3B8] hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Configuration & Waiter & Resize */}
            <div className="space-y-3 rounded-2xl bg-[#0B0F14]/80 p-4 text-xs">
              <div className="font-semibold text-[#22D3EE]">Layout &amp; Staff Assignment</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Width Units</span>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={selectedTable.widthUnits}
                    onChange={(e) => updateTableField(selectedTable.id, { widthUnits: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#A78BFA]/20 bg-[#131C2E] px-2.5 py-1.5 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Height Units</span>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={selectedTable.heightUnits}
                    onChange={(e) => updateTableField(selectedTable.id, { heightUnits: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#A78BFA]/20 bg-[#131C2E] px-2.5 py-1.5 text-white"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[#94A3B8] flex items-center gap-1">
                  <UserCheck className="h-3.5 w-3.5" /> Assigned Waiter
                </span>
                <select
                  value={selectedTable.assignedWaiterId || ''}
                  onChange={(e) =>
                    updateTableField(selectedTable.id, { assignedWaiterId: e.target.value || null })
                  }
                  className="w-full rounded-lg border border-[#A78BFA]/20 bg-[#131C2E] px-2.5 py-1.5 text-white"
                >
                  <option value="">Unassigned</option>
                  {waiters.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.user.name} ({w.employeeCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[#94A3B8]">Manual Occupancy Status</span>
                <select
                  value={selectedTable.occupancyStatus}
                  onChange={(e) => updateTableField(selectedTable.id, { occupancyStatus: e.target.value })}
                  className="w-full rounded-lg border border-[#A78BFA]/20 bg-[#131C2E] px-2.5 py-1.5 text-white"
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="OCCUPIED">Occupied</option>
                  <option value="RESERVED">Reserved</option>
                </select>
              </label>
            </div>

            {/* Active Session Orders & Bill */}
            <div className="space-y-3 rounded-2xl bg-[#0B0F14]/80 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#22D3EE]">Session Orders &amp; Bill</span>
                <span className="font-mono-num font-bold text-white">
                  {sym}{selectedTable.currentOrderAmount.toFixed(2)}
                </span>
              </div>
              {!selectedTable.activeSession ? (
                <p className="text-[#94A3B8]">Table currently has no active customer session.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {selectedTable.activeSession.orders.map((o: any) => (
                    <div key={o.id} className="rounded-xl bg-[#131C2E] p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span className="font-mono-num text-[#A78BFA]">{o.orderNumber}</span>
                        <span className="text-[#22D3EE]">{o.status}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#EDE9FE]">
                        {o.items.map((i: any) => `${i.quantity}× ${i.itemName}`).join(', ')}
                      </div>
                    </div>
                  ))}
                  {selectedTable.activeSession.serviceRequests.length > 0 && (
                    <div className="pt-1 text-[11px] text-purple-300">
                      Requests:{' '}
                      {selectedTable.activeSession.serviceRequests
                        .map((r: any) => `${r.category} (${r.status})`)
                        .join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Table QR Code Card */}
            <div className="space-y-3 rounded-2xl bg-[#0B0F14]/80 p-4 text-xs text-center">
              <div className="font-semibold text-[#22D3EE] flex items-center justify-center gap-1.5">
                <QrCode className="h-4 w-4" />
                Unique Table QR Code
              </div>
              {qrPreview && (
                <>
                  <img
                    src={qrPreview.dataUrl}
                    alt={qrPreview.label}
                    className="mx-auto h-32 w-32 rounded-xl border border-[#A78BFA]/30 bg-white p-1.5"
                  />
                  <div className="truncate font-mono-num text-[10px] text-[#94A3B8]">
                    {qrPreview.targetUrl}
                  </div>
                  <div className="flex gap-2 justify-center">
                    <a
                      href={qrPreview.dataUrl}
                      download={`dineflow-table-${selectedTable.tableNumber}-qr.png`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-white font-semibold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    <button
                      onClick={() => regenerateQr(selectedTable.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#22D3EE]/40 px-3 py-1.5 text-[#22D3EE] font-semibold cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Table Modal */}
      {showAddTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={addTable} className="bento-card w-full max-w-sm rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Add Table &amp; QR Code</h3>
              <button type="button" onClick={() => setShowAddTable(false)} className="text-[#94A3B8] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="number"
              min={1}
              value={newTableNum}
              onChange={(e) => setNewTableNum(e.target.value)}
              placeholder="Table Number (auto if blank)"
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
            />
            <input
              type="number"
              min={1}
              max={24}
              value={newCapacity}
              onChange={(e) => setNewCapacity(Number(e.target.value))}
              placeholder="Seat Capacity"
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
            />
            <select
              value={newSectionId}
              onChange={(e) => setNewSectionId(e.target.value)}
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="">Default Section</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3 text-xs font-bold text-white cursor-pointer"
            >
              Create Table &amp; Generate QR
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

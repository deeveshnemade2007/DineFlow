import { useState } from 'react';
import { CalendarClock, CheckCircle2, Search, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface PublicTable {
  id: string;
  tableNumber: number;
  label: string;
  capacity: number;
  floor: { name: string };
  section?: { name: string } | null;
}

export function ReservationPage() {
  const [slug, setSlug] = useState('');
  const [restaurant, setRestaurant] = useState<{ name: string; address?: string } | null>(null);
  const [tables, setTables] = useState<PublicTable[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successBooking, setSuccessBooking] = useState<any>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [guestCount, setGuestCount] = useState(2);
  const [tableId, setTableId] = useState('');
  const [reservedAt, setReservedAt] = useState('');
  const [notes, setNotes] = useState('');

  const [cancelCode, setCancelCode] = useState('');
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);

  const loadRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const data = await apiRequest<{ restaurant: any; tables: PublicTable[] }>(
        `/operations/public/${slug.trim()}/tables`
      );
      setRestaurant(data.restaurant);
      setTables(data.tables);
    } catch (err: any) {
      setError(err.message || 'Restaurant not found');
      setRestaurant(null);
    }
  };

  const submitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const iso = new Date(reservedAt).toISOString();
      const res = await apiRequest<{ reservation: any }>(
        `/operations/public/${slug.trim()}/reservations`,
        {
          method: 'POST',
          body: JSON.stringify({
            customerName,
            customerPhone,
            customerEmail,
            guestCount: Number(guestCount),
            tableId: tableId || null,
            reservedAt: iso,
            notes,
          }),
        }
      );
      setSuccessBooking(res.reservation);
    } catch (err: any) {
      setError(err.message || 'Failed to book reservation');
    }
  };

  const cancelReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCancelMsg(null);
    try {
      await apiRequest(`/operations/public/reservations/${cancelCode.trim()}/cancel`, { method: 'POST' });
      setCancelMsg(`Booking ${cancelCode.trim()} has been cancelled.`);
    } catch (err: any) {
      setCancelMsg(err.message || 'Could not cancel booking');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <div className="bento-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7C3AED]/20 text-[#A78BFA]">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Table Reservations</h1>
            <p className="text-xs text-[#94A3B8]">
              Look up a restaurant by slug to check live tables and book without overlapping slots.
            </p>
          </div>
        </div>

        <form onSubmit={loadRestaurant} className="mt-5 flex gap-2">
          <input
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="Enter restaurant slug (e.g. nebula-bistro)"
            className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-4 py-2.5 text-sm text-white outline-none focus:border-[#22D3EE]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C3AED] px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Search className="h-4 w-4" />
            Find Tables
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {successBooking && (
          <div className="mt-5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
              <CheckCircle2 className="h-5 w-5" />
              Reservation Request Submitted!
            </div>
            <p className="mt-1 text-xs text-[#EDE9FE]">
              Booking Code: <span className="font-mono-num font-bold text-[#22D3EE]">{successBooking.bookingCode}</span> • Status: {successBooking.status}
            </p>
          </div>
        )}

        {restaurant && (
          <form onSubmit={submitReservation} className="mt-6 space-y-4 border-t border-[#A78BFA]/15 pt-6">
            <h2 className="font-subheading text-lg font-bold text-white">Book at {restaurant.name}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Your Full Name"
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
              />
              <input
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone Number"
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
              />
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="Email (optional)"
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
              />
              <input
                type="number"
                min={1}
                max={24}
                value={guestCount}
                onChange={(e) => setGuestCount(Number(e.target.value))}
                placeholder="Guests"
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm font-mono-num text-white"
              />
              <input
                type="datetime-local"
                required
                value={reservedAt}
                onChange={(e) => setReservedAt(e.target.value)}
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
              />
              <select
                value={tableId}
                onChange={(e) => setTableId(e.target.value)}
                className="rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="">Any Available Table</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} ({t.capacity} seats • {t.floor.name}{t.section ? ` / ${t.section.name}` : ''})
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferred seating or celebration notes..."
              rows={2}
              className="w-full rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-white"
            />
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-6 py-3 text-sm font-semibold text-white cursor-pointer"
            >
              Confirm Reservation Request
            </button>
          </form>
        )}
      </div>

      <div className="bento-card rounded-3xl p-6">
        <h3 className="font-subheading text-sm font-bold text-white flex items-center gap-2">
          <XCircle className="h-4 w-4 text-red-400" />
          Cancel Existing Reservation
        </h3>
        <form onSubmit={cancelReservation} className="mt-3 flex gap-2">
          <input
            required
            value={cancelCode}
            onChange={(e) => setCancelCode(e.target.value)}
            placeholder="Booking Code (e.g. RES-A1B2C3)"
            className="flex-1 rounded-xl border border-[#A78BFA]/20 bg-[#0B0F14] px-3.5 py-2 text-sm font-mono-num text-white"
          />
          <button type="submit" className="rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-300 cursor-pointer">
            Cancel Booking
          </button>
        </form>
        {cancelMsg && <p className="mt-2 text-xs text-[#22D3EE]">{cancelMsg}</p>}
      </div>
    </div>
  );
}

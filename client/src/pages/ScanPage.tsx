import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode, ArrowRight } from 'lucide-react';

export function ScanPage() {
  const [tokenInput, setTokenInput] = useState('');
  const navigate = useNavigate();

  const handleGo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    // Allow pasting full /dine/:token URL or bare token
    const match = trimmed.match(/\/dine\/([^/?#]+)/);
    const token = match ? match[1] : trimmed;
    navigate(`/dine/${token}`);
  };

  return (
    <div className="min-h-[calc(100vh-64px)] grid-backdrop flex items-center justify-center px-4 py-12">
      <div className="bento-card w-full max-w-md rounded-3xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#22D3EE]/15 text-[#22D3EE]">
          <QrCode className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">Open Table QR Session</h1>
        <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
          Scan a table QR code with your phone camera, or paste a table QR token / URL generated from
          the Owner or Manager Tables &amp; QR dashboard.
        </p>

        <form onSubmit={handleGo} className="mt-6 space-y-3 text-left">
          <input
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste QR token or http://.../dine/<token>"
            className="w-full rounded-xl border border-[#A78BFA]/25 bg-[#0B0F14] px-4 py-3 text-sm font-mono-num text-white outline-none focus:border-[#22D3EE]"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] py-3 text-sm font-semibold text-white cursor-pointer"
          >
            Enter Table Menu
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

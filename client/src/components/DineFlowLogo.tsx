export function DineFlowLogo({
  customLogoUrl,
  size = 36,
  showWordmark = true,
}: {
  customLogoUrl?: string | null;
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {customLogoUrl ? (
        <img
          src={customLogoUrl}
          alt="Restaurant Logo"
          style={{ width: size, height: size }}
          className="rounded-xl object-cover border border-[#7C3AED]/40 shadow-lg shadow-[#7C3AED]/20"
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0 drop-shadow-[0_0_12px_rgba(34,211,238,0.4)]"
        >
          <defs>
            <linearGradient id="dfNeonGrad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7C3AED" />
              <stop offset="55%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="44" height="44" rx="13" fill="#0F172A" stroke="url(#dfNeonGrad)" strokeWidth="2.2" />
          {/* Orbit / Cloche Arc */}
          <path
            d="M12 29C12 22.3726 17.3726 17 24 17C30.6274 17 36 22.3726 36 29"
            stroke="url(#dfNeonGrad)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {/* Base Table Line */}
          <path d="M10 33H38" stroke="#22D3EE" strokeWidth="2.6" strokeLinecap="round" />
          {/* QR / Smart Node Dots */}
          <rect x="21.5" y="10.5" width="5" height="5" rx="1.5" fill="#22D3EE" />
          <circle cx="24" cy="25.5" r="3" fill="#A78BFA" />
        </svg>
      )}
      {showWordmark && (
        <div className="leading-none">
          <span className="font-display text-lg font-extrabold tracking-tight neon-text-gradient">
            DineFlow
          </span>
          <span className="block text-[10px] font-subheading uppercase tracking-[0.2em] text-[#94A3B8]">
            Smart Dining OS
          </span>
        </div>
      )}
    </div>
  );
}

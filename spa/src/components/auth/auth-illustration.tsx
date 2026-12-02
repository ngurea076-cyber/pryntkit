/**
 * Animated brand illustration for the auth pages: a poster being designed — a cursor
 * fills in the text, colours float in, sparkles twinkle and a download badge bobs.
 * Animations are CSS (index.css, `pk-*`) and stop when the user prefers reduced motion.
 */
export function AuthIllustration() {
  return (
    <svg viewBox="0 0 440 380" className="h-auto w-full max-w-[440px]" role="img" aria-label="A poster being designed and downloaded">
      <defs>
        <linearGradient id="pk-poster" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#0b4fd9" />
          <stop offset="0.55" stopColor="#3d7be8" />
          <stop offset="1" stopColor="#7aa6ee" />
        </linearGradient>
        <linearGradient id="pk-sun" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd200" />
          <stop offset="1" stopColor="#f7971e" />
        </linearGradient>
        <filter id="pk-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#0b1b3f" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Soft halo */}
      <circle cx="220" cy="190" r="160" fill="#ffffff" opacity="0.08" />
      <circle cx="220" cy="190" r="118" fill="#ffffff" opacity="0.07" />

      {/* Drifting shapes */}
      <circle className="pk-drift" cx="58" cy="80" r="9" fill="#ffd200" />
      <rect className="pk-drift-alt" x="370" y="60" width="18" height="18" rx="4" fill="#ffffff" opacity="0.7" />
      <path className="pk-drift" d="M392 300 l14 24 h-28z" fill="#7aa6ee" />
      <circle className="pk-drift-alt" cx="40" cy="300" r="12" fill="none" stroke="#ffffff" strokeWidth="4" opacity="0.6" />

      {/* Poster card */}
      <g className="pk-float" filter="url(#pk-shadow)">
        <g transform="rotate(-4 220 190)">
          <rect x="130" y="48" width="180" height="250" rx="22" fill="#ffffff" />
          <rect x="142" y="60" width="156" height="150" rx="14" fill="url(#pk-poster)" />
          {/* Scene: sun + hills */}
          <circle className="pk-pulse" cx="256" cy="104" r="20" fill="url(#pk-sun)" />
          <path d="M142 186 q36 -44 76 -10 q30 -30 80 2 v18 a14 14 0 0 1 -14 14 h-128 a14 14 0 0 1 -14 -14z" fill="#ffffff" opacity="0.28" />
          <rect x="156" y="74" width="56" height="12" rx="6" fill="#ffffff" opacity="0.35" />
          {/* Text lines being "typed" */}
          <rect className="pk-type pk-type-1" x="156" y="224" width="128" height="12" rx="6" fill="#0b1b3f" />
          <rect className="pk-type pk-type-2" x="156" y="246" width="96" height="9" rx="4.5" fill="#9aa6bd" />
          <rect className="pk-type pk-type-3" x="156" y="264" width="112" height="9" rx="4.5" fill="#c9d4e6" />
        </g>
      </g>

      {/* Colour palette chip */}
      <g className="pk-float-slow" filter="url(#pk-shadow)">
        <rect x="34" y="150" width="96" height="44" rx="22" fill="#ffffff" />
        <circle cx="58" cy="172" r="10" fill="#0b4fd9" />
        <circle cx="82" cy="172" r="10" fill="#ff0080" />
        <circle cx="106" cy="172" r="10" fill="#ffd200" />
      </g>

      {/* Download badge */}
      <g className="pk-float-alt" filter="url(#pk-shadow)">
        <rect x="318" y="208" width="92" height="64" rx="20" fill="#ffffff" />
        <g className="pk-bounce">
          <path d="M348 226 v18 m-8 -8 l8 8 l8 -8" stroke="#0b4fd9" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
        <path d="M338 254 h20" stroke="#0b4fd9" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="368" y="230" width="28" height="7" rx="3.5" fill="#c9d4e6" />
        <rect x="368" y="244" width="20" height="7" rx="3.5" fill="#e3f7e8" />
      </g>

      {/* Cursor moving over the poster */}
      <g className="pk-cursor">
        <path d="M0 0 l0 26 l7 -7 l5 11 l5 -2 l-5 -11 l10 0z" fill="#0b1b3f" stroke="#ffffff" strokeWidth="2" strokeLinejoin="round" />
      </g>

      {/* Sparkles */}
      <path className="pk-twinkle" d="M330 70 l4 12 l12 4 l-12 4 l-4 12 l-4 -12 l-12 -4 l12 -4z" fill="#ffd200" />
      <path className="pk-twinkle pk-delay-1" d="M96 250 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3z" fill="#ffffff" />
      <path className="pk-twinkle pk-delay-2" d="M110 52 l2.5 7 l7 2.5 l-7 2.5 l-2.5 7 l-2.5 -7 l-7 -2.5 l7 -2.5z" fill="#ffffff" />
    </svg>
  );
}

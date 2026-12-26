interface SentinexLogoProps {
  size?: "sm" | "md";
  showSubtitle?: boolean;
}

/**
 * Custom geometric brand mark representing a 3D biometric aperture,
 * interlocking hexagonal shield, and autonomous neural verification core.
 */
export function SentinexLogo({
  size = "md",
  showSubtitle = false,
}: SentinexLogoProps) {
  const iconDim = size === "sm" ? 28 : 34;

  return (
    <div className="flex shrink-0 items-center gap-2.5 text-left">
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="stxBg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#141821" />
            <stop offset="100%" stopColor="#090b0f" />
          </linearGradient>
          <linearGradient id="stxStroke" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f4f2ed" />
            <stop offset="55%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>

        {/* Precision dark chamfered container */}
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="10"
          fill="url(#stxBg)"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="1"
        />

        {/* Subtle corner reticle ticks */}
        <path
          d="M9 12V9H12M28 9H31V12M31 28V31H28M12 31H9V28"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
          strokeLinecap="round"
        />

        {/* Outer hexagonal biometric frame */}
        <path
          d="M20 7.5L30.8 13.75V26.25L20 32.5L9.2 26.25V13.75L20 7.5Z"
          stroke="url(#stxStroke)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Inner interlocking prism / stylized geometric 'S' aperture */}
        <path
          d="M24.6 15.6C24.6 14 22.6 13 20 13C17.4 13 15.4 14 15.4 15.7C15.4 17.5 17.4 18.2 20 18.8C22.6 19.4 24.6 20.1 24.6 22C24.6 23.8 22.6 25 20 25C17.4 25 15.4 23.9 15.4 22.2"
          stroke="#f4f2ed"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Vertical axis scan hairlines */}
        <line x1="20" y1="7.5" x2="20" y2="11" stroke="#38bdf8" strokeWidth="1" opacity="0.8" />
        <line x1="20" y1="27" x2="20" y2="32.5" stroke="#34d399" strokeWidth="1" opacity="0.8" />

        {/* Autonomous biometric live node */}
        <circle cx="30.8" cy="13.75" r="1.9" fill="#34d399" />
        <circle cx="9.2" cy="26.25" r="1.6" fill="#38bdf8" />
      </svg>

      <div className="flex flex-col leading-none">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-bold tracking-tight text-[#f4f2ed] ${
              size === "sm" ? "text-[14px]" : "text-[15px]"
            }`}
          >
            Sentinex
          </span>
          <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-[2px] font-mono text-[8px] font-semibold uppercase tracking-[0.16em] text-sky-300">
            ID
          </span>
        </div>
        {showSubtitle && (
          <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.22em] text-neutral-500">
            Biometric Systems
          </span>
        )}
      </div>
    </div>
  );
}

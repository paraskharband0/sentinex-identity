interface FaceOvalOverlayProps {
  progress: number; // 0..1
  facePresent: boolean;
  qualityOk: boolean;
  verdictColor?: string;
}

export function FaceOvalOverlay({
  progress,
  facePresent,
  qualityOk,
  verdictColor,
}: FaceOvalOverlayProps) {
  const rx = 112;
  const ry = 148;
  const perimeter =
    Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const dashOffset = perimeter * (1 - Math.max(0, Math.min(1, progress)));

  const strokeColor =
    verdictColor ??
    (facePresent ? (qualityOk ? "#22d3ee" : "#f59e0b") : "#475569");

  return (
    <svg
      viewBox="0 0 640 480"
      className="pointer-events-none absolute inset-0 h-full w-full"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <mask id="ovalMask">
          <rect width="640" height="480" fill="white" />
          <ellipse cx="320" cy="235" rx={rx} ry={ry} fill="black" />
        </mask>
      </defs>

      {/* Subtle dark vignette outside oval */}
      <rect
        width="640"
        height="480"
        fill="rgba(7, 11, 20, 0.56)"
        mask="url(#ovalMask)"
      />

      {/* Base guide oval */}
      <ellipse
        cx="320"
        cy="235"
        rx={rx}
        ry={ry}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeOpacity="0.45"
        strokeDasharray="6 6"
      />

      {/* Active progress ring */}
      <ellipse
        cx="320"
        cy="235"
        rx={rx}
        ry={ry}
        fill="none"
        stroke="#22d3ee"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={perimeter}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 320 235)"
        className="transition-all duration-150"
      />

      {/* Corner reticle marks */}
      <g stroke={strokeColor} strokeWidth="2.5" fill="none" opacity="0.8">
        <path d="M 188 92 L 188 70 L 210 70" />
        <path d="M 452 92 L 452 70 L 430 70" />
        <path d="M 188 378 L 188 400 L 210 400" />
        <path d="M 452 378 L 452 400 L 430 400" />
      </g>
    </svg>
  );
}

interface SparklineProps {
  data: number[];
  color?: string;
  height?: number;
  min?: number;
  max?: number;
}

export function Sparkline({
  data,
  color = "#22d3ee",
  height = 44,
  min,
  max,
}: SparklineProps) {
  if (data.length < 2) {
    return (
      <div
        className="flex w-full items-center justify-center rounded border border-white/[0.06] bg-[#06070a] font-mono text-[10px] text-neutral-500"
        style={{ height }}
      >
        waiting for signal...
      </div>
    );
  }

  const lo = min ?? Math.min(...data);
  const hi = max ?? Math.max(...data);
  const span = Math.max(1e-4, hi - lo);

  const width = 240;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - 4 - ((v - lo) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible rounded border border-white/[0.06] bg-[#06070a]"
      style={{ height }}
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

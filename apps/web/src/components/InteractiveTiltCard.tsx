import { useRef, useState, type ReactNode } from "react";

interface InteractiveTiltCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * Real mouse-tracking 3D perspective tilt container with a dynamic
 * specular light sheen reacting to cursor coordinates.
 */
export function InteractiveTiltCard({
  children,
  className = "",
}: InteractiveTiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState({
    transform: "perspective(1100px) rotateX(0deg) rotateY(0deg)",
    glowX: 50,
    glowY: 50,
    active: false,
  });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateY = (x - 0.5) * 10;
    const rotateX = (0.5 - y) * 10;
    setStyle({
      transform: `perspective(1100px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-2px)`,
      glowX: x * 100,
      glowY: y * 100,
      active: true,
    });
  };

  const handleLeave = () => {
    setStyle({
      transform: "perspective(1100px) rotateX(0deg) rotateY(0deg)",
      glowX: 50,
      glowY: 50,
      active: false,
    });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transform: style.transform,
        transition: style.active
          ? "transform 0.08s ease-out"
          : "transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)",
        transformStyle: "preserve-3d",
      }}
      className={`relative overflow-hidden ${className}`}
    >
      {/* Dynamic specular highlight following cursor */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: style.active ? 1 : 0,
          background: `radial-gradient(320px circle at ${style.glowX}% ${style.glowY}%, rgba(125, 211, 252, 0.16), transparent 65%)`,
        }}
      />
      {children}
    </div>
  );
}

import type { ReactNode } from "react";

interface RingProps {
  /** 0..1 */
  progress: number;
  size: number;
  stroke: number;
  colour: string;
  trackOpacity?: number;
  children?: ReactNode;
}

export function Ring({ progress, size, stroke, colour, trackOpacity = 0.22, children }: RingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity={trackOpacity}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colour}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          opacity={progress > 0.001 ? 1 : 0}
          style={{ transition: "stroke-dashoffset 140ms linear, stroke 300ms, opacity 200ms" }}
        />
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

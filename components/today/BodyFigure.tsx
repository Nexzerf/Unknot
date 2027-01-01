"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import type { PainZone } from "@/lib/biomechanics/routine";

export type BodyView = "back" | "front";

interface BodyFigureProps {
  view: BodyView;
  /** 0..1 highlight strength for a zone. */
  intensity: (zone: PainZone) => number;
  onToggle?: (zone: PainZone) => void;
  className?: string;
}

interface ZoneShape {
  zone: PainZone;
  /** Touch target in a 360 x 400 frame: centre, radii and rotation in degrees. */
  area: readonly [cx: number, cy: number, rx: number, ry: number, rotation: number];
}

/**
 * From behind, the viewer's left is the person's left. From the front it is the other way round.
 * The glow itself is /figures/{view}-{zone}.webp, rendered on the same body as the picture.
 */
const ZONES: Record<BodyView, readonly ZoneShape[]> = {
  back: [
    { zone: "trap-left", area: [124, 188, 44, 24, -12] },
    { zone: "trap-right", area: [236, 188, 44, 24, 12] },
    { zone: "neck", area: [180, 142, 30, 34, 0] },
    { zone: "scapula-left", area: [148, 260, 27, 50, -4] },
    { zone: "scapula-right", area: [212, 260, 27, 50, 4] },
  ],
  front: [
    { zone: "trap-right", area: [124, 187, 44, 24, -12] },
    { zone: "trap-left", area: [236, 187, 44, 24, 12] },
    { zone: "chest", area: [180, 246, 74, 34, 0] },
  ],
};

/** Upper-body figure with tense zones. Interactive when `onToggle` is given. */
export function BodyFigure({ view, intensity, onToggle, className = "" }: BodyFigureProps) {
  const sides = view === "back" ? ["ซ้าย", "ขวา"] : ["ขวา", "ซ้าย"];

  return (
    <div className={className} aria-hidden="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          className="relative isolate aspect-[9/10] w-full"
          initial={{ opacity: 0, scaleX: 0.9 }}
          animate={{ opacity: 1, scaleX: 1 }}
          exit={{ opacity: 0, scaleX: 0.9 }}
          transition={{ duration: 0.16 }}
        >
          <Image
            src={`/figures/${view}.webp`}
            alt=""
            fill
            unoptimized
            loading="eager"
            draggable={false}
            className="figure-image select-none"
          />
          {ZONES[view].map(({ zone, area: [cx, cy] }) => {
            const strength = intensity(zone);
            const glow = `url(/figures/${view}-${zone}.webp)`;
            return (
              <motion.div
                key={zone}
                initial={false}
                animate={{ opacity: strength, scale: strength > 0 ? 1 : 0.94 }}
                style={{
                  transformOrigin: `${(cx / 360) * 100}% ${(cy / 400) * 100}%`,
                  WebkitMaskImage: glow,
                  maskImage: glow,
                }}
                className="figure-glow pointer-events-none absolute inset-0"
              />
            );
          })}

          {onToggle && (
            <svg viewBox="0 0 360 400" className="absolute inset-0 h-full w-full overflow-visible">
              {ZONES[view].map(({ zone, area: [cx, cy, rx, ry, rotation] }) => {
                const active = intensity(zone) > 0;
                return (
                  <g key={zone} onClick={() => onToggle(zone)} className="group cursor-pointer">
                    <ellipse
                      cx={cx}
                      cy={cy}
                      rx={rx}
                      ry={ry}
                      transform={`rotate(${rotation} ${cx} ${cy})`}
                      fill="transparent"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={active ? 5 : 4.5}
                      strokeWidth="1.5"
                      className={`transition-all duration-200 ${active ? "fill-white stroke-white" : "fill-white/50 stroke-black/45 group-hover:fill-white"}`}
                    />
                  </g>
                );
              })}
              <g fill="var(--ink-2)" fontSize="13" textAnchor="middle">
                <text x="34" y="176">
                  {sides[0]}
                </text>
                <text x="326" y="176">
                  {sides[1]}
                </text>
              </g>
            </svg>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

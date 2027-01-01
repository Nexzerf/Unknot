import { useId } from "react";
import { LM } from "@/lib/ai/landmarks";
import type { ExerciseId } from "@/lib/biomechanics/exercises";
import type { Baseline } from "@/lib/biomechanics/calibration";
import { buildGhost, type Point } from "@/lib/canvas/ghostGuide";

/** Reference proportions, so the library shows exactly the shape the live guide will draw. */
const MODEL: Baseline = {
  view: "front",
  baselineEarShoulderY: 0.52,
  earShoulderLeft: 0.52,
  earShoulderRight: 0.52,
  baselineShoulderSlope: 0,
  baselineCVAProxy: 0.1,
  shoulderWidth: 34,
  neckLength: 26,
  earHalfWidth: 0.2,
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  headDirection: { x: 0, y: 0, z: -1 },
  shoulderYaw: 0,
  trunkLean: 0,
  capturedAt: 0,
};

const FRONT: Record<number, Point> = {
  [LM.LEFT_SHOULDER]: { x: 67, y: 58 },
  [LM.RIGHT_SHOULDER]: { x: 33, y: 58 },
};
const SIDE: Record<number, Point> = {
  [LM.LEFT_SHOULDER]: { x: 46, y: 62 },
  [LM.RIGHT_SHOULDER]: { x: 46, y: 62 },
  [LM.NOSE]: { x: 66, y: 36 },
  [LM.LEFT_EAR]: { x: 54, y: 36 },
  [LM.RIGHT_EAR]: { x: 54, y: 36 },
};

/** Cropped per exercise, so every figure fills its frame. */
const VIEW_BOX: Record<ExerciseId, string> = {
  "chin-tuck": "6 12 90 86",
  "levator-stretch": "8 16 84 82",
  "w-retraction": "-6 8 112 90",
  "chest-opener": "-20 2 140 96",
};

export function ExerciseFigure({ id, className = "" }: { id: ExerciseId; className?: string }) {
  const fade = useId();
  const joints = id === "chin-tuck" ? SIDE : FRONT;
  const ghost = buildGhost(id, "left", (index) => joints[index] ?? { x: 50, y: 50 }, MODEL);
  const path = ghost.limbs
    .map((limb) => limb.map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(""))
    .join("");

  const side = id === "chin-tuck";
  const head = ghost.head;

  return (
    <svg
      viewBox={VIEW_BOX[id]}
      className={className}
      fill="none"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={fade} gradientUnits="userSpaceOnUse" x1="0" y1="66" x2="0" y2="100">
          <stop offset="0" stopColor="var(--figure)" />
          <stop offset="1" stopColor="var(--figure)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {side ? (
        <path d="M47 58C36 62 33 76 35 104H61C64 84 62 66 53 58Z" fill={`url(#${fade})`} />
      ) : (
        <path d="M29 56H71C71 74 65 84 66 104H34C35 84 29 74 29 56Z" fill={`url(#${fade})`} />
      )}
      <g stroke="var(--figure)">
        {side ? (
          <path d="M48 62L51 44" strokeWidth="13" />
        ) : (
          <>
            <path d={`M50 57L${head?.centre.x ?? 50} ${head?.centre.y ?? 40}`} strokeWidth="11" />
            <path d={path} strokeWidth="10" />
          </>
        )}
      </g>
      {head && (
        <ellipse
          cx={head.centre.x}
          cy={head.centre.y}
          rx={head.rx}
          ry={head.ry}
          transform={`rotate(${(head.rotation * 180) / Math.PI} ${head.centre.x} ${head.centre.y})`}
          fill="var(--figure)"
          stroke="var(--canvas)"
          strokeWidth="1.5"
        />
      )}
      <g stroke="currentColor" strokeWidth="1.6">
        <path d={path} />
        {ghost.gaze && head && (
          <path
            d={`M${head.centre.x} ${head.centre.y}L${ghost.gaze.x + 1} ${ghost.gaze.y + 1}`}
            strokeDasharray="0.1 3.6"
          />
        )}
        {ghost.plumb && (
          <path
            d={`M${ghost.plumb[0].x} ${ghost.plumb[0].y}L${ghost.plumb[1].x} ${ghost.plumb[1].y}`}
            strokeDasharray="0.1 3.6"
          />
        )}
        {side && <path d="M88 36H76m4-4L76 36l4 4" />}
      </g>
    </svg>
  );
}

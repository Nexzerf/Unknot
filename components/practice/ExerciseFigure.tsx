import Image from "next/image";
import type { ExerciseId } from "@/lib/biomechanics/exercises";

/** Direction of movement, drawn over the picture in a 640 x 480 frame. */
const MOVEMENT: Record<ExerciseId, string[]> = {
  "chin-tuck": ["M150 112H212", "M194 96L212 112L194 128"],
  "levator-stretch": ["M236 214L206 282", "M203 258L206 282L227 271"],
  "w-retraction": ["M196 372L242 346", "M219 345L242 346L230 366", "M444 372L398 346", "M421 345L398 346L410 366"],
  "chest-opener": ["M150 300H88", "M106 284L88 300L106 316", "M490 300H552", "M534 284L552 300L534 316"],
};

/** The finished position of an exercise, with arrows showing which way to move. */
export function ExerciseFigure({ id, className = "" }: { id: ExerciseId; className?: string }) {
  return (
    <div className={`relative aspect-[4/3] ${className}`} aria-hidden="true">
      <Image
        src={`/figures/${id}.webp`}
        alt=""
        fill
        unoptimized
        draggable={false}
        className="figure-image select-none"
      />
      <svg
        viewBox="0 0 640 480"
        className="absolute inset-0 h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {MOVEMENT[id].map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
    </div>
  );
}

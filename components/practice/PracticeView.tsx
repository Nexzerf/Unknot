"use client";

import { Play } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/glass/Button";
import { screeningOpen } from "@/lib/state/shell";
import { EXERCISES, EXERCISE_IDS, type ExercisePrescription } from "@/lib/biomechanics/exercises";
import { buildRoutine, parseRoutine, routineSeconds, serializeRoutine } from "@/lib/biomechanics/routine";
import { EXERCISE_COPY, prescriptionText } from "@/lib/content/exercises";
import { screeningState, useHydrated, usePrefs } from "@/lib/state/prefs";
import { ExerciseFigure } from "./ExerciseFigure";
import { Studio } from "./Studio";

const FULL_SET = buildRoutine([]);

const single = (exerciseId: ExercisePrescription["exerciseId"]): ExercisePrescription => ({
  exerciseId,
  reps: EXERCISES[exerciseId].defaultReps,
  side: "both",
});

/** The URL is the source of truth: `?q=<routine>&start=1` opens the studio with that exact queue. */
export function PracticeView() {
  const router = useRouter();
  const params = useSearchParams();
  const hydrated = useHydrated();
  const prefs = usePrefs();
  const [round, setRound] = useState(0);

  const query = params.get("q");
  const routine = useMemo(() => {
    const parsed = parseRoutine(query);
    return parsed.length > 0 ? parsed : FULL_SET;
  }, [query]);
  const wantsStudio = params.get("start") === "1";
  const cleared = hydrated && screeningState(prefs) === "clear";

  // Deep links (e.g. from a posture reminder) still have to pass the red-flag screening first.
  useEffect(() => {
    if (wantsStudio && hydrated && !cleared) screeningOpen.set(true);
  }, [cleared, hydrated, wantsStudio]);

  const open = (queue: readonly ExercisePrescription[]) => {
    if (!cleared) screeningOpen.set(true);
    router.push(`/practice?q=${serializeRoutine(queue)}&start=1`);
  };
  const exit = () => router.replace("/practice");

  if (wantsStudio && cleared) {
    return (
      <Studio
        key={round}
        routine={routine}
        onExit={exit}
        onRepeat={() => setRound((count) => count + 1)}
      />
    );
  }

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-2">
        <div>
          <h1 className="text-[2rem] leading-tight font-semibold sm:text-[2.5rem]">ฝึกท่า</h1>
          <p className="mt-1 text-ink-2">
            โค้ชดูท่าผ่านกล้องและบอกทันทีเมื่อฟอร์มหลุด ภาพไม่ออกจากเครื่องนี้
          </p>
        </div>
        <Button onClick={() => open(FULL_SET)}>
          <Play className="size-5" strokeWidth={1.5} aria-hidden="true" />
          <span className="tabular">ฝึกครบชุด {Math.round(routineSeconds(FULL_SET) / 60)} นาที</span>
        </Button>
      </div>

      <ul className="grid gap-x-12 border-t border-hairline lg:grid-cols-2">
        {EXERCISE_IDS.map((id) => {
          const copy = EXERCISE_COPY[id];
          const step = single(id);
          return (
            <li key={id} className="flex gap-5 border-b border-hairline py-6 sm:gap-7">
              <ExerciseFigure id={id} className="-ml-1 size-28 shrink-0 self-center sm:size-36" />
              <div className="min-w-0 flex-1">
                <h2 className="text-[1.3rem] leading-snug font-semibold">{copy.name}</h2>
                <p className="text-ink-2">{copy.subtitle}</p>
                <p className="mt-2 leading-relaxed">{copy.benefit}</p>
                <p className="tabular mt-1 text-[0.9rem] text-ink-2">
                  {prescriptionText(step, EXERCISES[id].holdSeconds, EXERCISES[id].sided)}
                </p>
                <Button variant="quiet" onClick={() => open([step])} className="mt-3 min-h-11 px-5">
                  ฝึกท่านี้
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 max-w-2xl text-[0.9rem] leading-relaxed text-ink-2">
        ท่าเหล่านี้ออกแบบมาเพื่อดูแลท่าทางและป้องกันอาการเมื่อย ไม่ใช่การรักษา
        ถ้าเจ็บแปลบ ชา หรือเวียนหัวระหว่างฝึก ให้หยุดแล้วปรึกษาแพทย์หรือนักกายภาพบำบัด
      </p>
    </div>
  );
}

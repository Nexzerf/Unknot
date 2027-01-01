"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/glass/Button";
import { LiquidGlassCard } from "@/components/glass/LiquidGlass";
import { useAccount } from "@/components/shell/AccountProvider";
import { useScreeningGate } from "@/components/shell/ScreeningSheet";
import { buildRoutine, serializeRoutine, type PainZone } from "@/lib/biomechanics/routine";
import { getTodayPain, saveTodayPain } from "@/lib/db/repository";
import { screeningState, useHydrated, usePrefs } from "@/lib/state/prefs";
import { screeningOpen } from "@/lib/state/shell";
import { PainMap } from "./PainMap";
import { RedFlagAdvisory } from "./RedFlagAdvisory";
import { RoutineCard } from "./RoutineCard";

const SAVE_DELAY_MS = 700;

export function TodayView() {
  const router = useRouter();
  const gate = useScreeningGate();
  const prefs = usePrefs();
  const hydrated = useHydrated();
  const { ownerId, resolved } = useAccount();
  const [zones, setZones] = useState<PainZone[]>([]);
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    if (!resolved) return;
    let active = true;
    getTodayPain(ownerId)
      .then((saved) => {
        if (active) setZones((current) => (current.length > 0 ? current : saved));
      })
      .catch((error: unknown) => console.error("[unknot] Pain log unavailable", error));
    return () => {
      active = false;
    };
  }, [ownerId, resolved]);

  useEffect(() => {
    if (!edited) return;
    const save = () =>
      void saveTodayPain(zones).catch((error: unknown) =>
        console.error("[unknot] Pain log not saved", error),
      );
    const timer = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [edited, zones]);

  const toggle = (zone: PainZone) => {
    setEdited(true);
    setZones((current) =>
      current.includes(zone) ? current.filter((item) => item !== zone) : [...current, zone],
    );
  };

  const routine = useMemo(() => buildRoutine(zones), [zones]);
  const flagged = hydrated && screeningState(prefs) === "flagged";

  const start = () =>
    gate(() => {
      if (edited) void saveTodayPain(zones);
      router.push(`/practice?q=${serializeRoutine(routine)}&start=1`);
    });

  return (
    <div className="grid flex-1 gap-x-14 gap-y-8 lg:grid-cols-[1fr_25rem] lg:items-center">
      <section>
        <div className="mb-5 text-center">
          <h1 className="text-[2rem] leading-tight font-semibold sm:text-[2.5rem]">
            วันนี้ตึงตรงไหน
          </h1>
          <p className="mt-1 text-ink-2">แตะจุดที่เมื่อย แล้วเราจะจัดท่าให้พอดีกับคุณ</p>
        </div>
        <PainMap selected={zones} onToggle={toggle} />
      </section>

      <section className="mx-auto w-full max-w-md lg:max-w-none">
        {flagged ? (
          <LiquidGlassCard className="p-5 sm:p-6">
            <RedFlagAdvisory />
            <Button
              variant="quiet"
              onClick={() => screeningOpen.set(true)}
              className="mt-4 w-full"
            >
              ตอบคำถามอีกครั้ง
            </Button>
          </LiquidGlassCard>
        ) : (
          <>
            <RoutineCard routine={routine} personalised={zones.length > 0} onStart={start} />
            <button
              type="button"
              onClick={() => screeningOpen.set(true)}
              className="mx-auto mt-3 flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.9rem] text-ink-2 transition-colors hover:text-ink"
            >
              <ShieldCheck className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
              เช็กอาการที่ควรพบแพทย์
            </button>
          </>
        )}
      </section>
    </div>
  );
}

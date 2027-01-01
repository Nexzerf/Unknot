"use client";

import { useState } from "react";
import { SegmentedControl } from "@/components/glass/SegmentedControl";
import { ZONE_LABEL } from "@/lib/content/exercises";
import { PAIN_ZONES, type PainZone } from "@/lib/biomechanics/routine";
import { BodyFigure, type BodyView } from "./BodyFigure";

interface PainMapProps {
  selected: readonly PainZone[];
  onToggle: (zone: PainZone) => void;
}

export function PainMap({ selected, onToggle }: PainMapProps) {
  const [view, setView] = useState<BodyView>("back");

  const toggle = (zone: PainZone) => {
    // Show the side of the body a zone lives on when it is picked from the list.
    if (zone === "chest") setView("front");
    if (zone.startsWith("scapula")) setView("back");
    onToggle(zone);
  };

  return (
    <div className="flex flex-col items-center">
      <SegmentedControl
        label="มุมมองร่างกาย"
        value={view}
        onChange={setView}
        options={[
          { value: "back", label: "ด้านหลัง" },
          { value: "front", label: "ด้านหน้า" },
        ]}
      />
      <BodyFigure
        view={view}
        intensity={(zone) => (selected.includes(zone) ? 1 : 0)}
        onToggle={toggle}
        className="mt-2 w-full max-w-[24rem]"
      />
      <ul className="-mt-4 flex max-w-md flex-wrap justify-center gap-2" aria-label="จุดที่ตึง">
        {PAIN_ZONES.map((zone) => {
          const active = selected.includes(zone);
          return (
            <li key={zone}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => toggle(zone)}
                className={`glass flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.95rem] transition-colors ${active ? "font-medium" : "text-ink-2"}`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full transition-colors ${active ? "bg-warn" : "border border-ink-3"}`}
                />
                {ZONE_LABEL[zone]}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

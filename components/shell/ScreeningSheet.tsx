"use client";

import { useState } from "react";
import { Button } from "@/components/glass/Button";
import { Sheet } from "@/components/glass/Sheet";
import { RedFlagAdvisory } from "@/components/today/RedFlagAdvisory";
import { screeningState, setPrefs, useHydrated, usePrefs } from "@/lib/state/prefs";
import { screeningOpen } from "@/lib/state/shell";
import { useStore } from "@/lib/utils/store";

const QUESTIONS = [
  "มีอาการชา เสียวซ่า หรือปวดร้าวลงแขนหรือนิ้วมือไหม",
  "แขนหรือมืออ่อนแรงกะทันหัน หรือทำของหลุดมือบ่อยๆ ไหม",
  "เพิ่งบาดเจ็บรุนแรงที่คอหรือหลัง หรือปวดมากจนนอนไม่ได้ไหม",
] as const;

/** Three-question red-flag screening. Appears by itself on the first visit. */
export function ScreeningSheet() {
  const prefs = usePrefs();
  const hydrated = useHydrated();
  const requested = useStore(screeningOpen);
  const [postponed, setPostponed] = useState(false);
  // Answering fills in `prefs.screening`; the sheet must still stay open to show the advisory.
  const [answering, setAnswering] = useState(false);

  const firstVisit = hydrated && !postponed && prefs.screening === null;
  const open = requested || firstVisit || answering;
  const close = () => {
    setPostponed(true);
    setAnswering(false);
    screeningOpen.set(false);
  };

  return (
    <Sheet open={open} onClose={close} title="ขอเช็กก่อนเริ่มนิดหนึ่ง">
      <Questions onFlagged={() => setAnswering(true)} onDone={close} />
    </Sheet>
  );
}

function Questions({ onFlagged, onDone }: { onFlagged: () => void; onDone: () => void }) {
  const [answers, setAnswers] = useState<(boolean | null)[]>([null, null, null]);
  const [flagged, setFlagged] = useState(false);
  const complete = answers.every((answer) => answer !== null);

  const submit = () => {
    const status = answers.includes(true) ? "flagged" : "clear";
    setPrefs({ screening: { status, at: Date.now() } });
    if (status === "flagged") {
      setFlagged(true);
      onFlagged();
    } else {
      onDone();
    }
  };

  if (flagged) {
    return (
      <>
        <RedFlagAdvisory />
        <Button onClick={onDone} className="mt-6 w-full">
          รับทราบ
        </Button>
      </>
    );
  }

  return (
    <>
      <p className="mb-5 text-ink-2">
        ช่วงนี้คุณมีอาการเหล่านี้อยู่หรือเปล่า คำตอบเก็บไว้ในเครื่องนี้เท่านั้น
      </p>
      <ol className="divide-y divide-hairline border-y border-hairline">
        {QUESTIONS.map((question, index) => (
          <li key={question} className="py-4">
            <fieldset>
              <legend className="mb-3 leading-relaxed">{question}</legend>
              <div className="grid grid-cols-2 gap-2">
                {[false, true].map((value) => (
                  <label
                    key={String(value)}
                    className="flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-fill font-medium transition-colors has-checked:bg-ink has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
                  >
                    <input
                      type="radio"
                      name={`screening-${index}`}
                      className="sr-only"
                      checked={answers[index] === value}
                      onChange={() =>
                        setAnswers((current) => current.map((a, i) => (i === index ? value : a)))
                      }
                    />
                    {value ? "มี" : "ไม่มี"}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <Button onClick={submit} disabled={!complete} className="mt-6 w-full">
        เรียบร้อย
      </Button>
      <p className="mt-4 text-center text-[0.875rem] leading-relaxed text-ink-2">
        Unknot เป็นตัวช่วยดูแลท่าทางและป้องกันอาการเมื่อย ไม่ใช่เครื่องมือวินิจฉัยโรค
      </p>
    </>
  );
}

/** Runs `action` only after a clear screening; otherwise opens the questions. */
export function useScreeningGate(): (action: () => void) => void {
  const prefs = usePrefs();
  return (action) => {
    if (screeningState(prefs) === "clear") action();
    else screeningOpen.set(true);
  };
}

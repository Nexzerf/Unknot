"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/glass/Button";
import { SegmentedControl } from "@/components/glass/SegmentedControl";
import { useAccount } from "@/components/shell/AccountProvider";
import { useNow } from "@/components/shell/useNow";
import { BodyFigure } from "@/components/today/BodyFigure";
import { ZONE_LABEL } from "@/lib/content/exercises";
import { getHistory } from "@/lib/db/repository";
import { summarise, type DayValue, type ProgressSummary } from "@/lib/progress/aggregate";
import { DAY_MS, dayLabel, recentDays } from "@/lib/utils/time";
import { AccountSheet } from "./AccountSheet";
import { BarChart, TrendChart } from "./Charts";
import { DataControls } from "./DataControls";

const RANGES = [
  { value: 7, label: "7 วัน" },
  { value: 30, label: "30 วัน" },
] as const;

export function ProgressView() {
  const router = useRouter();
  const params = useSearchParams();
  const authResult = params.get("auth");
  const { available, resolved, ownerId, email } = useAccount();
  const [range, setRange] = useState<7 | 30>(7);
  const [sheetOpen, setSheetOpen] = useState(false);
  const now = useNow();

  const days = useMemo(() => recentDays(range, now), [range, now]);
  const history = useLiveQuery(
    () => (resolved ? getHistory(ownerId, now - 31 * DAY_MS) : undefined),
    [ownerId, resolved, now],
  );
  const summary = useMemo(() => (history ? summarise(history, days) : null), [history, days]);
  const empty =
    history !== undefined &&
    history.sessions.length + history.posture.length + history.pain.length === 0;

  return (
    <div className="pt-2">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[2rem] leading-tight font-semibold sm:text-[2.5rem]">พัฒนาการ</h1>
        <div className="flex flex-wrap items-center gap-2">
          {!empty && (
            <SegmentedControl label="ช่วงเวลา" value={range} options={RANGES} onChange={setRange} />
          )}
          {available && resolved && (
            <Button variant="quiet" onClick={() => setSheetOpen(true)} className="px-5">
              <CircleUserRound className="size-5" strokeWidth={1.5} aria-hidden="true" />
              {email ? "บัญชี" : "ซิงก์ข้ามเครื่อง"}
            </Button>
          )}
        </div>
      </div>

      {authResult === "error" && (
        <div role="alert" className="mb-7 flex flex-wrap items-center gap-3 rounded-[24px] bg-alert/10 px-5 py-4">
          <p className="flex-1 leading-relaxed">
            ลิงก์เข้าสู่ระบบหมดอายุหรือเปิดคนละเบราว์เซอร์ ขอลิงก์ใหม่ได้เลย
          </p>
          <Button
            variant="quiet"
            className="min-h-11 px-5"
            onClick={() => {
              router.replace("/progress");
              setSheetOpen(true);
            }}
          >
            ขอลิงก์ใหม่
          </Button>
        </div>
      )}

      {empty && <EmptyState />}
      {summary && !empty && <Dashboard summary={summary} range={range} />}

      <section className="mt-12 border-t border-hairline pt-7">
        <h2 className="text-[1.25rem] font-semibold">ข้อมูลเป็นของคุณ</h2>
        <p className="mt-1 mb-4 max-w-xl leading-relaxed text-ink-2">
          {email
            ? "ประวัติเก็บในเครื่องนี้ และซิงก์เฉพาะตัวเลขสรุปกับบัญชีของคุณ"
            : "ประวัติทั้งหมดเก็บอยู่ในเบราว์เซอร์นี้ ส่งออกเก็บไว้หรือย้ายไปเครื่องอื่นได้ทุกเมื่อ"}
        </p>
        <DataControls />
      </section>

      {available && <AccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <svg viewBox="0 0 240 72" className="mb-6 w-60 text-ink-3" fill="none" aria-hidden="true">
        <path
          d="M8 58c26 0 30-18 54-18s30 10 52 6 30-28 56-28 34 8 62-8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="0.1 7"
        />
      </svg>
      <p className="text-[1.3rem] leading-snug font-semibold">กราฟของคุณจะเริ่มตรงนี้</p>
      <p className="mt-2 max-w-sm leading-relaxed text-ink-2">
        ฝึกครั้งแรกแค่ไม่กี่นาที หรือเปิดเฝ้าระวังระหว่างทำงาน แล้วกลับมาดูความเปลี่ยนแปลง
      </p>
      <Link href="/" className={buttonClass("primary", "mt-6")}>
        เลือกจุดที่ตึงวันนี้
      </Link>
    </div>
  );
}

function trendText(change: number | null): string {
  if (change === null) return "เก็บข้อมูลอีกนิดเพื่อดูแนวโน้ม";
  if (Math.abs(change) < 2) return "ทรงตัวดี";
  return change > 0 ? `ดีขึ้น ${change} จากช่วงก่อน` : `ลดลง ${-change} จากช่วงก่อน`;
}

function Dashboard({ summary, range }: { summary: ProgressSummary; range: number }) {
  return (
    <div className="grid gap-x-14 gap-y-11 lg:grid-cols-2">
      <Panel
        title="คะแนนท่าทาง"
        value={summary.averageAlignment}
        unit="/100"
        note={trendText(summary.alignmentChange)}
        series={summary.alignment}
        seriesUnit=""
        empty="ยังไม่มีคะแนนในช่วงนี้"
      >
        <TrendChart title="คะแนนท่าทาง" series={summary.alignment} unit="" />
      </Panel>

      <Panel
        title="ความสมมาตรของไหล่"
        value={summary.averageSymmetry}
        unit="%"
        note={trendText(summary.symmetryChange)}
        series={summary.symmetry}
        seriesUnit="%"
        empty="ยังไม่มีข้อมูลไหล่ในช่วงนี้"
      >
        <TrendChart title="ความสมมาตรของไหล่" series={summary.symmetry} unit="%" />
      </Panel>

      <Panel
        title="ความสม่ำเสมอ"
        value={summary.sessionCount > 0 ? summary.totalMinutes : null}
        unit="นาที"
        note={`ฝึก ${summary.activeDays} จาก ${range} วัน รวม ${summary.sessionCount} ครั้ง`}
        series={summary.minutes}
        seriesUnit=" นาที"
        empty="ยังไม่ได้ฝึกในช่วงนี้"
      >
        <BarChart title="ความสม่ำเสมอ" series={summary.minutes} unit=" นาที" />
      </Panel>

      <PainHistory summary={summary} />
    </div>
  );
}

interface PanelProps {
  title: string;
  value: number | null;
  unit: string;
  note: string;
  series: readonly DayValue[];
  seriesUnit: string;
  empty: string;
  children: ReactNode;
}

function Panel({ title, value, unit, note, series, seriesUnit, empty, children }: PanelProps) {
  const rows = series.filter((item) => item.value);
  return (
    <section>
      <h2 className="font-medium text-ink-2">{title}</h2>
      {value === null ? (
        <p className="py-8 text-ink-2">{empty}</p>
      ) : (
        <>
          <p className="tabular text-[2.75rem] leading-tight font-semibold tracking-tight">
            {value}
            <span className="ml-1 text-[1.1rem] font-medium tracking-normal text-ink-2">{unit}</span>
          </p>
          <p className="tabular mb-3 text-ink-2">{note}</p>
          {children}
          <details className="mt-1">
            <summary className="inline-flex min-h-11 items-center text-[0.9rem] text-ink-2 hover:text-ink">
              ดูเป็นตาราง
            </summary>
            <table className="tabular w-full text-[0.95rem]">
              <thead className="sr-only">
                <tr>
                  <th scope="col">วัน</th>
                  <th scope="col">{title}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((item) => (
                  <tr key={item.day}>
                    <td className="py-1.5">{dayLabel(item.day, "long")}</td>
                    <td className="py-1.5 text-right">
                      {item.value}
                      {seriesUnit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function PainHistory({ summary }: { summary: ProgressSummary }) {
  const most = summary.zones[0];
  const strength = (zone: string) => {
    const days = summary.zones.find((item) => item.zone === zone)?.days ?? 0;
    return days === 0 ? 0 : 0.35 + 0.65 * (days / most.days);
  };
  const frontOnly = most?.zone === "chest" && summary.zones.length === 1;
  return (
    <section>
      <h2 className="font-medium text-ink-2">จุดที่ตึงบ่อย</h2>
      {!most ? (
        <p className="py-8 text-ink-2">ช่วงนี้ยังไม่ได้บันทึกจุดที่ตึง</p>
      ) : (
        <div className="mt-2 flex items-center gap-7">
          <BodyFigure view={frontOnly ? "front" : "back"} intensity={strength} className="w-40 shrink-0 sm:w-48" />
          <div className="min-w-0 flex-1">
            <p className="text-[1.3rem] leading-snug font-semibold">{ZONE_LABEL[most.zone]}</p>
            <ul className="tabular mt-3 divide-y divide-hairline">
              {summary.zones.map(({ zone, days }) => (
                <li key={zone} className="flex justify-between gap-3 py-1.5">
                  <span>{ZONE_LABEL[zone]}</span>
                  <span className="shrink-0 text-ink-2">{days} วัน</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

import type { GuardianSnapshot } from "@/lib/guardian/guardianController";
import { formatClock } from "@/lib/utils/time";
import { postureCopy } from "./postureCopy";

/** Content of the floating always-on-top window. */
export function PipPill({ snapshot }: { snapshot: GuardianSnapshot }) {
  const { label, dot } = postureCopy(snapshot);
  return (
    <div className="grid h-dvh place-items-center bg-canvas p-2 text-ink">
      <div className="glass flex h-full w-full items-center gap-3 rounded-[28px] px-5">
        <span className={`size-3.5 shrink-0 rounded-full transition-colors duration-500 ${dot}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate leading-snug font-medium">{label}</p>
          <p className="truncate text-[0.8rem] leading-snug text-ink-2">ท่าดีต่อเนื่อง</p>
        </div>
        <p className="tabular text-[1.5rem] leading-none font-semibold">
          {formatClock(snapshot.goodStreakMs)}
        </p>
      </div>
    </div>
  );
}

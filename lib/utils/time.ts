export const DAY_MS = 86_400_000;

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(time: number | Date): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The last `count` local days, oldest first. Built by calendar date, so DST never skips a day. */
export function recentDays(count: number, now: number = Date.now()): string[] {
  const today = new Date(now);
  return Array.from({ length: count }, (_, index) =>
    dayKey(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - index), 12),
    ),
  );
}

/** m:ss, or h:mm:ss from one hour. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

export function dayLabel(day: string, style: "short" | "long" = "short"): string {
  const date = new Date(`${day}T12:00:00`);
  return new Intl.DateTimeFormat(
    "th-TH",
    style === "short"
      ? { day: "numeric", month: "short" }
      : { weekday: "long", day: "numeric", month: "long" },
  ).format(date);
}

export const weekdayLabel = (day: string): string =>
  new Intl.DateTimeFormat("th-TH", { weekday: "narrow" }).format(new Date(`${day}T12:00:00`));

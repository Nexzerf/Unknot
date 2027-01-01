import type { GuardianSnapshot } from "@/lib/guardian/guardianController";

/** Status text and dot colour shared by the Guardian tab and the floating pill. */
export function postureCopy({ phase, state, reason }: GuardianSnapshot): {
  label: string;
  detail: string;
  dot: string;
} {
  if (phase === "suspended") {
    return { label: "พักไว้ระหว่างฝึก", detail: "จะเฝ้าต่อให้เมื่อฝึกเสร็จ", dot: "bg-ink-3" };
  }
  if (phase !== "watching") {
    return { label: "ยังไม่ได้เฝ้าระวัง", detail: "", dot: "bg-ink-3" };
  }
  if (state === "away") {
    return { label: "ไม่อยู่หน้ากล้อง", detail: "กลับมานั่งเมื่อไหร่ เราจะเฝ้าต่อให้เอง", dot: "bg-ink-3" };
  }
  if (state === "drifting") {
    return reason === "tilt"
      ? { label: "ไหล่เริ่มเอียง", detail: "ลองขยับให้น้ำหนักลงสองข้างเท่าๆ กัน", dot: "bg-warn" }
      : { label: "คอเริ่มยื่น", detail: "ลองเก็บคาง แล้วยืดตัวขึ้นอีกนิด", dot: "bg-warn" };
  }
  return { label: "ท่านั่งกำลังดี", detail: "ทำงานต่อได้เลย เราคอยดูให้อยู่", dot: "bg-good" };
}

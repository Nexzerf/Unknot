import { HeartPulse } from "lucide-react";

export function RedFlagAdvisory() {
  return (
    <div role="alert" className="rounded-[24px] bg-alert/10 p-5">
      <HeartPulse className="mb-3 size-7 text-alert" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-[1.1rem] leading-snug font-semibold">แวะให้ผู้เชี่ยวชาญดูก่อนดีกว่า</p>
      <p className="mt-2 leading-relaxed">
        อาการที่คุณบอกมาอาจเกี่ยวกับเส้นประสาทหรือการบาดเจ็บ
        ควรพบแพทย์หรือนักกายภาพบำบัดก่อนเริ่มออกกำลัง ระหว่างนี้เราพักการฝึกไว้ให้ก่อน
      </p>
      <p className="mt-2 leading-relaxed">
        ถ้าแขนขาอ่อนแรงเร็วขึ้น หรือกลั้นปัสสาวะไม่ได้ ให้ไปห้องฉุกเฉินหรือโทร{" "}
        <a href="tel:1669" className="tabular font-semibold underline underline-offset-4">
          1669
        </a>
      </p>
    </div>
  );
}

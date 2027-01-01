import { Camera, CameraOff, CloudOff, type LucideIcon } from "lucide-react";
import type { StudioErrorCode } from "@/lib/studio/studioSession";

const NOTICES: Record<StudioErrorCode, { icon: LucideIcon; title: string; body: string }> = {
  denied: {
    icon: CameraOff,
    title: "ยังไม่ได้เปิดสิทธิ์กล้อง",
    body: "แตะไอคอนกล้องหรือแม่กุญแจข้างช่องที่อยู่เว็บ เลือกอนุญาต แล้วลองอีกครั้ง ภาพจากกล้องจะอยู่ในเครื่องคุณเท่านั้น",
  },
  missing: {
    icon: CameraOff,
    title: "หากล้องไม่เจอ",
    body: "ลองต่อเว็บแคม หรือเปิด Unknot ในมือถือหรือโน้ตบุ๊กที่มีกล้องหน้า",
  },
  busy: {
    icon: Camera,
    title: "กล้องกำลังถูกใช้อยู่",
    body: "ปิดแอปประชุมหรือแท็บอื่นที่ใช้กล้องอยู่ แล้วลองอีกครั้ง",
  },
  unsupported: {
    icon: CameraOff,
    title: "เบราว์เซอร์นี้เปิดกล้องไม่ได้",
    body: "ลองเปิดลิงก์นี้ใน Chrome, Edge หรือ Safari รุ่นล่าสุดแทนเบราว์เซอร์ในแอปแชต",
  },
  unknown: {
    icon: CameraOff,
    title: "เปิดกล้องไม่สำเร็จ",
    body: "ลองโหลดหน้าใหม่ หรือถอดแล้วเสียบกล้องอีกครั้ง",
  },
  model: {
    icon: CloudOff,
    title: "โหลดโค้ชไม่สำเร็จ",
    body: "การโหลดครั้งแรกต้องใช้อินเทอร์เน็ต เช็กสัญญาณแล้วลองอีกครั้ง ครั้งต่อไปจะเปิดได้เร็วขึ้น",
  },
};

export function CameraNotice({ code }: { code: StudioErrorCode }) {
  const { icon: Icon, title, body } = NOTICES[code];
  return (
    <div role="alert" className="text-center">
      <Icon className="mx-auto mb-4 size-9" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-[1.3rem] leading-snug font-semibold">{title}</p>
      <p className="mx-auto mt-2 max-w-sm leading-relaxed opacity-80">{body}</p>
    </div>
  );
}

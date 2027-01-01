import Link from "next/link";
import { buttonClass } from "@/components/glass/Button";

export default function NotFound() {
  return (
    <div className="grid flex-1 place-items-center text-center">
      <div>
        <h1 className="text-[1.6rem] font-semibold">ไม่เจอหน้านี้</h1>
        <p className="mt-2 mb-6 text-ink-2">ลิงก์อาจเปลี่ยนไปแล้ว กลับไปเริ่มที่หน้าวันนี้ได้เลย</p>
        <Link href="/" className={buttonClass()}>
          ไปหน้าวันนี้
        </Link>
      </div>
    </div>
  );
}

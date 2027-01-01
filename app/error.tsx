"use client";

import { Button } from "@/components/glass/Button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="grid flex-1 place-items-center text-center">
      <div>
        <h1 className="text-[1.6rem] font-semibold">มีบางอย่างสะดุด</h1>
        <p className="mt-2 mb-6 text-ink-2">ข้อมูลในเครื่องของคุณยังอยู่ครบ ลองเปิดหน้านี้ใหม่อีกครั้ง</p>
        <Button onClick={reset}>ลองใหม่</Button>
      </div>
    </div>
  );
}

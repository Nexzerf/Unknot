"use client";

import { Download, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/glass/Button";
import { useAccount } from "@/components/shell/AccountProvider";
import { ImportError, exportData, importData } from "@/lib/db/transfer";
import { dayKey } from "@/lib/utils/time";

const IMPORT_ERROR: Record<string, string> = {
  not_json: "อ่านไฟล์นี้ไม่ได้ ลองเลือกไฟล์ .json ที่ส่งออกจาก Unknot",
  wrong_format: "ไฟล์นี้ไม่ได้มาจาก Unknot",
  newer_version: "ไฟล์นี้มาจาก Unknot รุ่นใหม่กว่า โหลดหน้าใหม่แล้วลองอีกครั้ง",
};

export function DataControls() {
  const { ownerId, syncNow } = useAccount();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const download = async () => {
    try {
      const blob = new Blob([JSON.stringify(await exportData(ownerId), null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `unknot-${dayKey(Date.now())}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage("ส่งออกแล้ว เก็บไฟล์ไว้ในที่ปลอดภัยนะ");
    } catch {
      setMessage("ส่งออกไม่สำเร็จ ลองอีกครั้ง");
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const { imported, skipped } = await importData(await file.text(), ownerId);
      setMessage(
        imported > 0
          ? `นำเข้าแล้ว ${imported} รายการ${skipped > 0 ? ` ข้ามรายการที่ซ้ำหรืออ่านไม่ได้ ${skipped} รายการ` : ""}`
          : "ไม่มีรายการใหม่ ข้อมูลนี้อยู่ในเครื่องแล้ว",
      );
      if (ownerId && imported > 0) void syncNow();
    } catch (error) {
      setMessage(
        (error instanceof ImportError && IMPORT_ERROR[error.message]) ||
          "นำเข้าไม่สำเร็จ ลองอีกครั้ง",
      );
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="quiet" onClick={() => void download()}>
          <Download className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
          ส่งออกข้อมูล
        </Button>
        <Button variant="quiet" onClick={() => input.current?.click()}>
          <Upload className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
          นำเข้าข้อมูล
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="เลือกไฟล์ที่ส่งออกจาก Unknot"
          onChange={(event) => void upload(event)}
        />
      </div>
      <p role="status" className="tabular mt-3 min-h-6 text-ink-2">
        {message}
      </p>
    </div>
  );
}

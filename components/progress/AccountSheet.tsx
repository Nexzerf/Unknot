"use client";

import { Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/glass/Button";
import { Sheet } from "@/components/glass/Sheet";
import { useAccount, type SyncStatus } from "@/components/shell/AccountProvider";

const SYNC_COPY: Record<SyncStatus, string> = {
  idle: "พร้อมซิงก์",
  syncing: "กำลังซิงก์",
  synced: "ข้อมูลตรงกันทุกเครื่องแล้ว",
  error: "ยังซิงก์ไม่สำเร็จ ข้อมูลในเครื่องยังอยู่ครบ จะลองใหม่เมื่อออนไลน์",
};

interface AccountSheetProps {
  open: boolean;
  onClose: () => void;
}

export function AccountSheet({ open, onClose }: AccountSheetProps) {
  const { email } = useAccount();
  return (
    <Sheet open={open} onClose={onClose} title={email ? "บัญชีของคุณ" : "ซิงก์ข้ามเครื่อง"}>
      {email ? <SignedIn /> : <SignIn />}
    </Sheet>
  );
}

function SignedIn() {
  const { email, sync, syncNow, signOut } = useAccount();
  return (
    <>
      <p className="font-medium break-all">{email}</p>
      <p role="status" className="mt-1 text-ink-2">
        {SYNC_COPY[sync]}
      </p>
      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button variant="quiet" onClick={() => void signOut()}>
          ออกจากระบบ
        </Button>
        <Button onClick={() => void syncNow()} disabled={sync === "syncing"}>
          ซิงก์ตอนนี้
        </Button>
      </div>
      <p className="mt-4 text-[0.9rem] leading-relaxed text-ink-2">
        เมื่อออกจากระบบ ประวัติของบัญชีนี้จะไม่แสดงในเครื่อง และกลับมาเมื่อเข้าสู่ระบบอีกครั้ง
      </p>
    </>
  );
}

type State = "idle" | "sending" | "sent" | "failed";

function SignIn() {
  const { sendMagicLink, signInWithGoogle } = useAccount();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("sending");
    setState((await sendMagicLink(email.trim()).catch(() => false)) ? "sent" : "failed");
  };
  const google = async () => {
    setState("sending");
    // On success the browser leaves for Google, so there is nothing more to show.
    if (!(await signInWithGoogle().catch(() => false))) setState("failed");
  };

  if (state === "sent") {
    return (
      <div role="status">
        <Mail className="mb-3 size-8" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-[1.1rem] leading-snug font-semibold">ส่งลิงก์ไปที่อีเมลแล้ว</p>
        <p className="mt-1 leading-relaxed text-ink-2">
          เปิดลิงก์ใน {email} ด้วยเบราว์เซอร์เดียวกันนี้ ถ้าไม่เจอลองดูในกล่องจดหมายขยะ
        </p>
        <Button variant="quiet" onClick={() => setState("idle")} className="mt-5 w-full">
          ใช้อีเมลอื่น
        </Button>
      </div>
    );
  }

  return (
    <>
      <p className="mb-5 leading-relaxed text-ink-2">
        เข้าสู่ระบบเพื่อดูประวัติได้ทุกเครื่อง เราซิงก์เฉพาะตัวเลขสรุป ไม่มีภาพหรือวิดีโอ
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <label htmlFor="account-email" className="mb-1.5 block font-medium">
          อีเมล
        </label>
        <input
          id="account-email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@example.com"
          className="h-12 w-full rounded-2xl bg-fill px-4 placeholder:text-ink-2"
        />
        <Button type="submit" disabled={state === "sending"} className="mt-3 w-full">
          {state === "sending" ? "กำลังส่ง" : "ส่งลิงก์เข้าสู่ระบบ"}
        </Button>
      </form>
      <Button
        variant="quiet"
        onClick={() => void google()}
        disabled={state === "sending"}
        className="mt-2 w-full"
      >
        เข้าสู่ระบบด้วย Google
      </Button>
      {state === "failed" && (
        <p role="alert" className="mt-4 leading-relaxed">
          <span className="mr-2 inline-block size-2 rounded-full bg-alert" aria-hidden="true" />
          เข้าสู่ระบบไม่สำเร็จ รอสักครู่แล้วลองอีกครั้ง
        </p>
      )}
    </>
  );
}

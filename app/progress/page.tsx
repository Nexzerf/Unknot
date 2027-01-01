import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgressView } from "@/components/progress/ProgressView";

export const metadata: Metadata = { title: "พัฒนาการ" };

export default function ProgressPage() {
  return (
    <Suspense>
      <ProgressView />
    </Suspense>
  );
}

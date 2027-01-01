import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeView } from "@/components/practice/PracticeView";

export const metadata: Metadata = { title: "ฝึกท่า" };

export default function PracticePage() {
  return (
    <Suspense>
      <PracticeView />
    </Suspense>
  );
}

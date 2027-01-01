import type { Metadata } from "next";
import { GuardianView } from "@/components/guardian/GuardianView";

export const metadata: Metadata = { title: "เฝ้าระวัง" };

export default function GuardianPage() {
  return <GuardianView />;
}

import type { Metadata } from "next";
import { AnalysisView } from "@/components/views/AnalysisView";

export const metadata: Metadata = { title: "Participant Analysis" };

export default function Page() {
  return <AnalysisView />;
}

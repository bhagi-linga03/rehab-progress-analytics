import type { Metadata } from "next";
import { MonitoringView } from "@/components/views/MonitoringView";

export const metadata: Metadata = { title: "Trend Monitoring" };

export default function Page() {
  return <MonitoringView />;
}

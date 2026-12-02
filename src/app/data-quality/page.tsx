import type { Metadata } from "next";
import { DataQualityView } from "@/components/views/DataQualityView";

export const metadata: Metadata = { title: "Data Quality" };

export default function Page() {
  return <DataQualityView />;
}

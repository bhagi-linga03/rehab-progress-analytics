import type { Metadata } from "next";
import { DataView } from "@/components/views/DataView";

export const metadata: Metadata = { title: "Upload Data" };

export default function Page() {
  return <DataView />;
}

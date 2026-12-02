import type { Metadata } from "next";
import { ParticipantsView } from "@/components/views/ParticipantsView";

export const metadata: Metadata = { title: "Participants" };

export default function Page() {
  return <ParticipantsView />;
}

import type { Metadata } from "next";
import { MessagesWorkspace } from "@/components/MessagesWorkspace";

export const metadata: Metadata = {
  title: "Messages",
};

export default function ProfessionalMessagesPage() {
  return <MessagesWorkspace />;
}

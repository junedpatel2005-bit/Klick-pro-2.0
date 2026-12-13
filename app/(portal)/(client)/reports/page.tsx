import type { Metadata } from "next";
import ClientReports from "@/routes/client/reports";

export const metadata: Metadata = {
  title: "Payment Reports & Receipts",
  description:
    "Download project payment receipts, escrow release statements, and milestone payment summaries.",
};

export default function Page() {
  return <ClientReports />;
}

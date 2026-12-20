import type { Metadata } from "next";
import ProfessionalReports from "@/routes/professional/reports";

export const metadata: Metadata = {
  title: "Reports & Statements",
};

export default function Page() {
  return <ProfessionalReports />;
}

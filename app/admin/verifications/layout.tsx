import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Verifications",
  description: "Review and adjudicate professional identity and credential documents.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

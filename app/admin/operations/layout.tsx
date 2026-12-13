import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Jobs & Disputes",
  description: "Oversee marketplace jobs, running contracts, and dispute escalations.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

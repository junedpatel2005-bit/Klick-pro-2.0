import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reports & Exports",
  description: "Generate analytics reports and export platform data.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

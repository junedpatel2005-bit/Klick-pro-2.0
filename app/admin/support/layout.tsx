import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Support & FAQs",
  description: "Manage public FAQs and resolve user support inquiries.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

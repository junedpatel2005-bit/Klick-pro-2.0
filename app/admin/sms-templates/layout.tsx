import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SMS Templates",
  description: "Customize transactional SMS notification templates.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Platform Settings",
  description: "Configure marketplace commission, withdrawal, and dispute policies.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

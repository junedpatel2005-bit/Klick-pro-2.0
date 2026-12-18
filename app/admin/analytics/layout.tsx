import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Website Analytics",
  description: "Monitor live Google Analytics traffic, visitor sources, top pages, and platform conversions.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

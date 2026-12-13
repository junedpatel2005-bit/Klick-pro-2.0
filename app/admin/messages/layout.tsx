import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Messages",
  description: "Communicate directly with marketplace clients and professionals.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

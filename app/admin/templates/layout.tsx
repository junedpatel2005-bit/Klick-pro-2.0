import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Email Templates",
  description: "Customize transactional marketplace email templates.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

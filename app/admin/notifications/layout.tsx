import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Notifications",
  description: "View platform alerts, activity feeds, and administrative updates.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

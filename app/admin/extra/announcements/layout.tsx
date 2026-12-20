import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sitewide Announcements",
};

export default function AdminExtraAnnouncementsLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

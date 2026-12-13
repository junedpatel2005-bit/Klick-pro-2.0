import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Users",
  description: "Manage registered client and professional accounts.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

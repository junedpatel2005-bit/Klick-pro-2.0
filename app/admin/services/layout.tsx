import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Services Catalog",
  description: "Manage marketplace service segments, categories, and subcategories.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

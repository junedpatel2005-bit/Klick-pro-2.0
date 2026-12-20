import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ENABLE_ADMIN_EXTRA_SECTION } from "@/config/extra-features";

export default function AdminExtraLayout({ children }: { children: ReactNode }) {
  if (!ENABLE_ADMIN_EXTRA_SECTION) {
    notFound();
  }
  return <>{children}</>;
}

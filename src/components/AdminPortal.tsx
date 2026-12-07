"use client";

import { Suspense } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { goBackSmart } from "@/lib/navigation-history";
import { AdminHeader } from "@/components/AdminHeader";
import { AdminSidebar } from "@/components/AdminSidebar";
import { AdminRealtime } from "@/components/AdminRealtime";
import { AdminSidebarProvider, useAdminSidebar } from "@/components/AdminSidebarContext";

function AdminPortalContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { collapsed } = useAdminSidebar();

  if (pathname?.startsWith("/admin/login")) return <>{children}</>;

  const isFullWidth =
    pathname?.startsWith("/admin/finance") || pathname?.startsWith("/admin/templates");
  const hasCustomSubpageBack =
    pathname === "/admin" ||
    /^\/admin\/users\/[^/]+$/.test(pathname ?? "") ||
    /^\/admin\/templates\/[^/]+$/.test(pathname ?? "") ||
    /^\/admin\/sms-templates\/[^/]+$/.test(pathname ?? "");

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50/60 text-slate-900 selection:bg-slate-200 selection:text-slate-900 antialiased">
      <AdminRealtime />
      <Suspense fallback={null}>
        <AdminSidebar />
      </Suspense>
      <main
        className={`flex flex-col min-h-screen transition-[padding] duration-200 ease-in-out ${
          collapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <AdminHeader />
        <div
          className={`flex-1 mx-auto w-full p-4 sm:p-6 lg:p-8 transition-all ${
            isFullWidth ? "max-w-[1780px]" : "max-w-7xl"
          }`}
        >
          {!hasCustomSubpageBack && (
            <button
              type="button"
              onClick={() => goBackSmart(router, "/admin")}
              className="mb-4 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

export function AdminPortal({ children }: { children: React.ReactNode }) {
  return (
    <AdminSidebarProvider>
      <AdminPortalContent>{children}</AdminPortalContent>
    </AdminSidebarProvider>
  );
}

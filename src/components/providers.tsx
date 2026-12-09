"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { GoogleMapsProvider } from "@/components/GoogleMapsProvider";
import { NavigationHistoryTracker } from "@/components/NavigationHistoryTracker";
import { NavigationProgressBar } from "@/components/NavigationProgressBar";
import { OAuthToastListener } from "@/components/OAuthToastListener";

// RealtimeNotifications is intentionally NOT mounted here: it belongs to the
// signed-in surfaces only (PortalShell, AdminPortal). Mounting it globally kept
// a socket open on marketing pages for anonymous visitors.
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <GoogleMapsProvider>
        <NavigationHistoryTracker />
        <NavigationProgressBar />
        {children}
        <Toaster
          position="top-right"
          duration={4500}
          visibleToasts={4}
          closeButton
        />
        <OAuthToastListener />
      </GoogleMapsProvider>
    </QueryClientProvider>
  );
}

"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getGaMeasurementId,
  isAnalyticsRouteExcluded,
  sanitizeAnalyticsPath,
  trackPageView,
} from "@/lib/analytics";

function GoogleAnalyticsPageTracker({
  measurementId,
  ready,
}: {
  measurementId: string;
  ready: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams.toString();
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !measurementId || isAnalyticsRouteExcluded(pathname)) return;
    const sanitizedPath = sanitizeAnalyticsPath(pathname, searchString);
    if (lastTrackedRef.current === sanitizedPath) return;

    lastTrackedRef.current = sanitizedPath;
    trackPageView(sanitizedPath);
  }, [ready, measurementId, pathname, searchString]);

  return null;
}

export function GoogleAnalytics() {
  const measurementId = getGaMeasurementId();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  if (!measurementId || isAnalyticsRouteExcluded(pathname)) {
    return null;
  }

  return (
    <>
      <Script
        id="google-analytics-src"
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
        strategy="afterInteractive"
      />
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        onReady={() => setReady(true)}
      >
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', '${measurementId}', { send_page_view: false, anonymize_ip: true });
        `}
      </Script>
      <Suspense fallback={null}>
        <GoogleAnalyticsPageTracker measurementId={measurementId} ready={ready} />
      </Suspense>
    </>
  );
}

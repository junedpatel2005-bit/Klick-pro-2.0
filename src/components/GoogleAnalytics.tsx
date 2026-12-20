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
  const [initDone, setInitDone] = useState(false);
  const [scriptLoaded, setScriptLoaded] = useState(false);

  if (!measurementId || isAnalyticsRouteExcluded(pathname)) {
    return null;
  }

  return (
    <>
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        onReady={() => setInitDone(true)}
      >
        {`
          (function(){
            window.dataLayer = window.dataLayer || [];
            window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
            var sensitive = new Set(["token","code","otp","email","phone","next","password","state","redirect"]);
            var params = new URLSearchParams(window.location.search);
            var clean = new URLSearchParams();
            params.forEach(function(v, k){ if (!sensitive.has(k.toLowerCase())) clean.append(k, v); });
            var q = clean.toString();
            var path = (window.location.pathname || "/") + (q ? "?" + q : "");
            window.gtag('js', new Date());
            window.gtag('config', '${measurementId}', {
              send_page_view: false,
              anonymize_ip: true,
              page_path: path,
              page_location: window.location.origin + path
            });
          })();
        `}
      </Script>
      {initDone ? (
        <Script
          id="google-analytics-src"
          src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
          strategy="afterInteractive"
          onLoad={() => setScriptLoaded(true)}
        />
      ) : null}
      <Suspense fallback={null}>
        <GoogleAnalyticsPageTracker measurementId={measurementId} ready={initDone && scriptLoaded} />
      </Suspense>
    </>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { BookOpen, Download, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import "swagger-ui-react/swagger-ui.css";

const SwaggerUI = dynamic(() => import("swagger-ui-react"), {
  ssr: false,
  loading: () => (
    <div className="space-y-4 p-6">
      <div className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-muted/70" />
    </div>
  ),
});

type SpecSummary = {
  version: string;
  endpointCount: number;
  operationCount: number;
};

export function SwaggerDocsViewer() {
  const [summary, setSummary] = useState<SpecSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/openapi.json", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as {
          info?: { version?: string };
          paths?: Record<string, Record<string, unknown>>;
        };
      })
      .then((spec) => {
        const paths = spec.paths ?? {};
        const endpointCount = Object.keys(paths).length;
        const httpMethods = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);
        let operationCount = 0;
        for (const item of Object.values(paths)) {
          for (const key of Object.keys(item ?? {})) {
            if (httpMethods.has(key.toLowerCase())) operationCount++;
          }
        }
        setSummary({
          version: spec.info?.version ?? "1.0.0",
          endpointCount,
          operationCount,
        });
        setError(null);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setError("Unable to load the OpenAPI specification. Please sign in as an administrator.");
      });

    return () => controller.abort();
  }, [reloadKey]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  Klick-Pro API Documentation (Swagger / OpenAPI)
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Cookie Session Active
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Interactive reference for all Marketplace, Client, Professional, Wallet, Verification,
                Webhook, and Admin API endpoints.
                {summary
                  ? ` OpenAPI v${summary.version} · ${summary.endpointCount} paths · ${summary.operationCount} operations.`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReloadKey((k) => k + 1)}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload Spec
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href="/api/openapi.json" target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                OpenAPI JSON
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href="/api/openapi.json?format=yaml" download="klick-pro-openapi.yaml">
                <Download className="h-3.5 w-3.5" />
                Download YAML
              </a>
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          {error}
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-border bg-white p-2 text-slate-900 shadow-xs sm:p-4">
          <SwaggerUI
            key={reloadKey}
            url="/api/openapi.json"
            docExpansion="list"
            defaultModelsExpandDepth={1}
            filter
            persistAuthorization
            withCredentials
          />
        </section>
      )}
    </div>
  );
}

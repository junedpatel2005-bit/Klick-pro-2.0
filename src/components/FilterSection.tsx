"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * Collapsible filter sidebar section with active-state indicator dot.
 */
export function FilterSection({
  title,
  active = false,
  children,
  defaultOpen = true,
}: {
  title: string;
  active?: boolean;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-t border-border/80 py-4 first:border-t-0 first:pt-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-foreground/80">{title}</h3>
          {active && (
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="Active filter" />
          )}
        </span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        )}
      </button>
      {open && <div className="mt-2.5 space-y-2">{children}</div>}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState, type ElementType } from "react";
import { Menu, MoreHorizontal, PlusCircle, Briefcase, Home } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { capitalizeWords } from "@/lib/utils";

export type NavigationItem = { to: string; icon: ElementType; label: string };
export type NavigationUser = {
  firstName: string;
  lastName: string;
  role: string;
  avatarUrl: string | null;
};

import { fetchUnreadMessagesCount } from "@/lib/messages-client";
import { fetchPortalNotifications, invalidateNotificationsCache } from "@/lib/notifications-client";

function useUnreadMessages(pathname: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (pathname.startsWith("/messages") || pathname.startsWith("/professional/messages")) {
      setCount(0);
      return;
    }
    let active = true;
    const load = (force = false) => {
      void fetchUnreadMessagesCount({ force }).then((unread) => {
        if (active) setCount(unread);
      });
    };
    load();
    const onMessage = () => load(true);
    window.addEventListener("servio:message", onMessage);
    window.addEventListener("servio:message-read", onMessage);
    return () => {
      active = false;
      window.removeEventListener("servio:message", onMessage);
      window.removeEventListener("servio:message-read", onMessage);
    };
  }, [pathname]);
  return count;
}

let lastNotificationPatchTime = 0;
let sharedNotificationCount = 0;
const notificationListeners = new Set<(count: number) => void>();
let notificationPollerActive = false;
let lastSharedLoadTime = 0;

function notifyCount(count: number) {
  sharedNotificationCount = count;
  for (const listener of notificationListeners) listener(count);
}

function refreshSharedNotificationCount(force = false) {
  const now = Date.now();
  if (!force && now - lastSharedLoadTime < 5000) return;
  lastSharedLoadTime = now;
  void fetchPortalNotifications({ force }).then((notifications) => {
    notifyCount(notifications.filter((notification) => !notification.readAt).length);
  });
}

function ensureSharedNotificationPoller() {
  if (typeof window === "undefined" || notificationPollerActive) return;
  notificationPollerActive = true;

  const onNotification = () => refreshSharedNotificationCount(true);
  const onNotificationsRead = () => {
    notifyCount(0);
    invalidateNotificationsCache();
  };
  const onFocus = () => {
    if (document.visibilityState === "visible") {
      refreshSharedNotificationCount(false);
    }
  };

  window.addEventListener("servio:notification", onNotification);
  window.addEventListener("servio:notifications-read", onNotificationsRead);
  window.addEventListener("focus", onFocus);
  setInterval(() => {
    if (document.visibilityState === "visible") {
      refreshSharedNotificationCount(false);
    }
  }, 60_000);
}

function useUnreadNotifications(pathname: string) {
  const [count, setCount] = useState(sharedNotificationCount);

  useEffect(() => {
    ensureSharedNotificationPoller();
    const listener = (newCount: number) => setCount(newCount);
    notificationListeners.add(listener);

    if (pathname.startsWith("/notifications")) {
      notifyCount(0);
      const now = Date.now();
      if (now - lastNotificationPatchTime > 5000) {
        lastNotificationPatchTime = now;
        void fetch("/api/portal/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ all: true }),
        }).then(() => {
          invalidateNotificationsCache();
          window.dispatchEvent(new CustomEvent("servio:notifications-read"));
        });
      }
    } else {
      refreshSharedNotificationCount(false);
    }

    return () => {
      notificationListeners.delete(listener);
    };
  }, [pathname]);

  return count;
}

const ACTIVE_NAV_PREFIXES: Record<string, string[]> = {
  "/professional/running-projects": ["/project/"],
  "/professional/my-jobs": ["/professional/job/", "/professional/jobs/"],
  "/my-jobs": ["/job/", "/project/"],
  "/discover": ["/pro/"],
};

function isNavItemActive(pathname: string, itemTo: string): boolean {
  const itemPath = itemTo.split("?")[0] ?? itemTo;
  if (pathname === itemPath || pathname.startsWith(`${itemPath}/`)) return true;
  const aliases = ACTIVE_NAV_PREFIXES[itemPath];
  return Boolean(aliases?.some((prefix) => pathname.startsWith(prefix)));
}

export function AppSidebar({
  items,
  pathname,
  user,
  collapsed = false,
  onToggleCollapse,
}: {
  items: NavigationItem[];
  pathname: string;
  user: NavigationUser;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const unreadMessages = useUnreadMessages(pathname);
  const unreadNotifications = useUnreadNotifications(pathname);
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-30 hidden border-r border-border bg-surface lg:block transition-[width] duration-200 ease-[cubic-bezier(0.2,0,0,1)] will-change-[width] overflow-hidden select-none ${
        collapsed ? "w-[72px]" : "w-64"
      }`}
    >
      <div className="flex h-16 items-center px-4 border-b border-border/40 overflow-hidden">
        {collapsed ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleCollapse?.();
            }}
            className="mx-auto cursor-pointer"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl overflow-hidden bg-white shadow-soft border border-slate-200/80">
              <img
                src="/logo-icon.png"
                alt="" aria-hidden="true"
                className="h-full w-full object-contain p-0.5"
              />
            </span>
          </button>
        ) : (
          <>
            <div className="flex items-center shrink-0">
              <Logo collapsed={false} />
            </div>
            {onToggleCollapse && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleCollapse();
                }}
                className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
          </>
        )}
      </div>

      <nav className="flex flex-col gap-1.5 px-4 py-3 overflow-hidden">
        {items.map((item) => {
          const active = isNavItemActive(pathname, item.to);
          return (
            <Link
              key={item.to}
              href={item.to}
              prefetch={false}
              title={collapsed ? item.label : undefined}
              className={`group relative flex h-10 w-full items-center rounded-xl transition-colors ${
                active
                  ? "bg-primary font-medium text-primary-foreground shadow-soft"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center">
                <item.icon className="h-5 w-5 transition-transform duration-150 group-hover:scale-105" />
              </div>
              <span
                className={`text-sm font-medium whitespace-nowrap overflow-hidden transition-opacity duration-150 ${
                  collapsed ? "opacity-0 pointer-events-none hidden" : "opacity-100"
                }`}
              >
                {item.label}
              </span>
              {item.label === "Messages" && unreadMessages > 0 && !active && (
                <span
                  className={
                    collapsed
                      ? "absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-cta px-1 text-[9px] font-bold text-cta-foreground"
                      : "ml-auto mr-3 grid h-5 min-w-5 place-items-center rounded-full bg-cta px-1 text-[10px] font-bold text-cta-foreground"
                  }
                >
                  {unreadMessages > 99 ? "99+" : unreadMessages}
                </span>
              )}
              {(item.label === "Notifications" || item.label === "Alerts") &&
                unreadNotifications > 0 &&
                !active && (
                  <span
                    className={
                      collapsed
                        ? "absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-cta px-1 text-[9px] font-bold text-cta-foreground"
                        : "ml-auto mr-3 grid h-5 min-w-5 place-items-center rounded-full bg-cta px-1 text-[10px] font-bold text-cta-foreground"
                    }
                  >
                    {unreadNotifications > 99 ? "99+" : unreadNotifications}
                  </span>
                )}
            </Link>
          );
        })}
      </nav>

      <div className="absolute inset-x-0 bottom-4 px-4 overflow-hidden">
        <div
          title={
            collapsed
              ? `${user.firstName} ${user.lastName} (${user.role.toLowerCase()})`
              : undefined
          }
          className={`flex h-12 w-full items-center rounded-xl border border-border bg-muted/50 transition-colors overflow-hidden ${
            collapsed ? "justify-center" : "px-1.5"
          }`}
        >
          <div className="grid h-10 w-10 shrink-0 place-items-center">
            <Avatar className="h-8 w-8">
              <AvatarImage
                src={user.avatarUrl ?? undefined}
                alt={`${user.firstName} ${user.lastName}`}
              />
              <AvatarFallback>
                {`${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
          </div>
          <div
            className={`min-w-0 whitespace-nowrap pl-1 transition-opacity duration-150 ${
              collapsed ? "opacity-0 pointer-events-none hidden" : "opacity-100"
            }`}
          >
            <p className="truncate text-sm font-semibold text-foreground capitalize">
              {capitalizeWords(`${user.firstName} ${user.lastName}`)}
            </p>
            <p className="text-xs capitalize text-muted-foreground">{user.role.toLowerCase()}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function AppMobileNavigation({
  items,
  allItems,
  pathname,
  user,
}: {
  items: NavigationItem[];
  allItems?: NavigationItem[];
  pathname: string;
  user?: NavigationUser;
}) {
  const unreadMessages = useUnreadMessages(pathname);
  const unreadNotifications = useUnreadNotifications(pathname);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const primaryItems = items.slice(0, 4);
  const drawerItems = allItems && allItems.length > 0 ? allItems : items;
  const isPro = user?.role === "PROFESSIONAL";

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur-md lg:hidden">
      <div className="flex items-center justify-around w-full px-1 py-1">
        {primaryItems.map((item) => {
          const active = isNavItemActive(pathname, item.to);
          const isMessages = item.label === "Messages" || item.to.includes("/messages");
          const isNotifications =
            item.label === "Notifications" ||
            item.label === "Alerts" ||
            item.to.includes("/notifications");
          const badgeCount = isMessages
            ? unreadMessages
            : isNotifications
              ? unreadNotifications
              : 0;

          return (
            <Link
              key={item.label}
              href={item.to}
              prefetch={false}
              className={`group flex flex-1 min-w-0 min-h-[44px] flex-col items-center justify-center gap-1 py-1 px-0.5 text-center transition-colors ${
                active
                  ? "text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <div className="relative grid place-items-center">
                <item.icon className="h-4.5 w-4.5 sm:h-5 sm:w-5 shrink-0 transition-transform group-active:scale-90" />
                {badgeCount > 0 && !active && (
                  <span className="absolute -top-1 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-cta px-0.5 text-[8px] font-bold text-cta-foreground leading-none shadow-xs">
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
              </div>
              <span className="w-full truncate text-[10px] leading-tight tracking-tight text-center">
                {item.label}
              </span>
            </Link>
          );
        })}

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label="More navigation options"
              className="group flex flex-1 min-w-0 min-h-[44px] flex-col items-center justify-center gap-1 py-1 px-0.5 text-center text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
            >
              <div className="relative grid place-items-center">
                <MoreHorizontal className="h-5 w-5 shrink-0" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-cta px-0.5 text-[8px] font-bold text-cta-foreground leading-none shadow-xs">
                    {unreadNotifications > 99 ? "99+" : unreadNotifications}
                  </span>
                )}
              </div>
              <span className="w-full truncate text-[10px] leading-tight tracking-tight text-center">
                More
              </span>
            </button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(20rem,calc(100vw-2rem))] p-0 flex flex-col">
            <SheetHeader className="border-b border-border px-5 py-4 text-left">
              <div className="pr-8">
                <Logo
                  collapsed={false}
                  href={isPro ? "/professional-home" : "/"}
                  onClick={() => setDrawerOpen(false)}
                />
              </div>
              <SheetTitle className="sr-only">Workspace Menu</SheetTitle>
              <SheetDescription className="pt-1 text-xs">
                {user?.firstName
                  ? `${capitalizeWords(`${user.firstName} ${user.lastName}`)} (${capitalizeWords(user.role)})`
                  : "Quick access to all portal tools"}
              </SheetDescription>
            </SheetHeader>

            <div className="px-4 pt-3 pb-2">
              <Link
                href={isPro ? "/professional/my-jobs" : "/post-job"}
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cta px-4 py-2.5 text-sm font-semibold text-cta-foreground shadow-sm transition hover:bg-cta/90"
              >
                {isPro ? <Briefcase className="h-4 w-4" /> : <PlusCircle className="h-4 w-4" />}
                {isPro ? "Browse Open Jobs" : "Post a New Job"}
              </Link>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
              <Link
                href={isPro ? "/professional-home" : "/"}
                prefetch={false}
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Home className="h-4.5 w-4.5 shrink-0" />
                <span className="truncate">Website Home</span>
              </Link>
              {drawerItems.map((item) => {
                const active = isNavItemActive(pathname, item.to);
                const isMessages = item.label === "Messages" || item.to.includes("/messages");
                const isNotifications =
                  item.label === "Notifications" ||
                  item.label === "Alerts" ||
                  item.to.includes("/notifications");
                const badgeCount = isMessages
                  ? unreadMessages
                  : isNotifications
                    ? unreadNotifications
                    : 0;
                return (
                  <Link
                    key={item.to}
                    href={item.to}
                    prefetch={false}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground shadow-soft"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <item.icon className="h-4.5 w-4.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {badgeCount > 0 && !active && (
                      <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-cta px-1.5 text-[10px] font-bold text-cta-foreground">
                        {badgeCount > 99 ? "99+" : badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}

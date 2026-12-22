"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import { motion, AnimatePresence } from "framer-motion";
import { Users, FileText, ShieldCheck, Newspaper, BarChart3, Megaphone, Mail, KeyRound, Settings, UserCheck, ArrowLeft, Loader2, LogOut, Bell, PenLine, Activity, SendHorizonal, Clapperboard, Music, Menu, X, Globe, ChevronDown, PanelLeft, Search, CornerDownLeft, type LucideIcon } from "lucide-react";
import { AlbizLogo, VerifiedBadge } from "./admin-components";
import { AdminSignIn, type SignInNotice } from "./auth-ui";
import { AdminSessionContext, useAdminSession, type AdminSessionUser } from "./admin-session";
import { ThemeSwitch } from "@/app/components/ThemeSwitch";

interface NavItem { icon: LucideIcon; label: string; href: string }

const navSections: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { icon: BarChart3, label: "Analytics", href: "/admin/analytics" },
      { icon: BarChart3, label: "Recommendation metrics", href: "/admin/rec-metrics" },
    ],
  },
  {
    label: "Community",
    items: [
      { icon: Users, label: "Users", href: "/admin/users" },
      { icon: FileText, label: "Content Manager", href: "/admin/content" },
      { icon: ShieldCheck, label: "Approvals", href: "/admin/approvals" },
      { icon: Newspaper, label: "News & Editorial", href: "/admin/news" },
    ],
  },
  {
    label: "Team",
    items: [
      { icon: UserCheck, label: "Authors", href: "/admin/authors" },
      { icon: PenLine, label: "Editors", href: "/admin/editors" },
      { icon: Clapperboard, label: "Uploaders", href: "/admin/uploaders" },
      { icon: KeyRound, label: "Roles", href: "/admin/roles" },
    ],
  },
  {
    label: "Platform",
    items: [
      { icon: Megaphone, label: "Ads", href: "/admin/ads" },
      { icon: Music, label: "Music Library", href: "/admin/music" },
      { icon: Activity, label: "System Tasks", href: "/admin/jobs" },
      { icon: Mail, label: "Emails", href: "/admin/emails" },
      { icon: SendHorizonal, label: "Broadcasts", href: "/admin/campaigns" },
      { icon: Bell, label: "Notifications", href: "/admin/notifications" },
      { icon: Globe, label: "Domains", href: "/admin/domains" },
      { icon: Settings, label: "Settings", href: "/admin/settings" },
    ],
  },
];

// Flat view — same 18 routes as navSections, just without the grouping.
// Used wherever a section header would get in the way (breadcrumb lookup,
// the "jump to a page" search).
const adminNavItems: NavItem[] = navSections.flatMap((s) => s.items);

function isNavItemActive(item: NavItem, pathname: string): boolean {
  return pathname === item.href || pathname.startsWith(item.href);
}

interface AdminUser { id: number; name: string; email: string; role: string; }

const ROLE_TITLES: Record<string, string> = {
  ADMIN: "Platform Administrator",
  AUTHOR: "Author",
  EDITOR: "Editor",
  UPLOADER: "Uploader",
};

function AdminAccountCard({ user, onSignOut, collapsed = false }: { user: AdminUser; onSignOut: () => void; collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  // Collapsed rail: just the avatar, no name/role/menu — there isn't room for
  // them, and expanding the sidebar first to reach "Sign out" is an acceptable
  // trade-off for a much narrower rail.
  if (collapsed) {
    return (
      <div className="px-4 pb-3 flex justify-center">
        <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0" title={user.name}>
          <span className="text-sm font-semibold text-accent">{user.name.charAt(0).toUpperCase()}</span>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative px-4 pb-3">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-surface-raised transition-colors cursor-pointer"
      >
        <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
          <span className="text-sm font-semibold text-accent">{user.name.charAt(0).toUpperCase()}</span>
        </div>
        <div className="flex-1 min-w-0 text-left">
          <span className="flex items-center gap-1">
            <span className="text-sm font-semibold text-foreground truncate">{user.name}</span>
            <VerifiedBadge className="flex-shrink-0" />
          </span>
          <p className="text-[11px] text-muted truncate">{ROLE_TITLES[user.role] ?? user.role}</p>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted flex-shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="absolute left-4 right-4 top-full mt-1 bg-background border border-border rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.12)] overflow-hidden z-20"
          >
            <p className="px-3 pt-2.5 pb-1.5 text-[11px] text-muted truncate border-b border-subtle">{user.email}</p>
            <Link
              href="/admin/account"
              onClick={() => setOpen(false)}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-surface-raised transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Account &amp; security
            </Link>
            <button
              onClick={onSignOut}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-accent hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AdminSidebar({
  user,
  onSignOut,
  onClose,
  collapsed = false,
  unreadCount,
  onOpenNotifications,
}: {
  user: AdminUser | null;
  onSignOut: () => void;
  onClose?: () => void;
  collapsed?: boolean;
  unreadCount: number;
  onOpenNotifications: () => void;
}) {
  const pathname = usePathname();
  const { websiteUrl } = useAdminSession();

  return (
    <aside className={`flex h-full flex-col bg-background border-r border-border flex-shrink-0 transition-[width] duration-200 ${collapsed ? "w-[76px]" : "w-64"}`}>
      {/* Logo */}
      <div className={`pt-6 pb-3 flex items-center gap-3 flex-shrink-0 ${collapsed ? "px-0 justify-center" : "px-6"}`}>
        <AlbizLogo size={32} />
        {!collapsed && <span className="text-foreground text-base font-bold">Albiz</span>}
        {onClose && (
          <button
            onClick={onClose}
            className="ml-auto p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-card transition-colors lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Account card */}
      {user && <AdminAccountCard user={user} onSignOut={onSignOut} collapsed={collapsed} />}

      {/* Navigation */}
      <nav className={`flex-1 py-2 space-y-0.5 overflow-y-auto overflow-x-hidden ${collapsed ? "px-2" : "px-3"}`}>
        {navSections.map((section, si) => (
          <div key={section.label}>
            {!collapsed && (
              <p className={`px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted ${si === 0 ? "pt-1" : "pt-4"}`}>
                {section.label}
              </p>
            )}
            {section.items.map((item) => {
              const active = isNavItemActive(item, pathname);
              const isNotifications = item.label === "Notifications";

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  onClick={() => { if (isNotifications) onOpenNotifications(); onClose?.(); }}
                  className={`flex items-center gap-3 py-2.5 rounded-lg transition-all duration-200 ${collapsed ? "px-0 justify-center" : "px-3"} ${active
                      ? "bg-subtle text-foreground border-l-2 border-accent"
                      : "text-muted-strong hover:text-foreground hover:bg-surface-raised border-l-2 border-transparent"
                    }`}
                >
                  <div className="relative flex-shrink-0">
                    <item.icon className="w-[18px] h-[18px]" />
                    {isNotifications && unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] rounded-full bg-accent-strong text-white text-[11px] font-bold flex items-center justify-center px-0.5 leading-none">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </div>
                  {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
                  {!collapsed && isNotifications && unreadCount > 0 && (
                    <span className="ml-auto text-[10px] font-semibold text-accent">{unreadCount}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer — user info + actions */}
      <div className="flex-shrink-0 border-t border-border">
        {/* Dark mode. This aside is rendered for both the desktop rail and the
            mobile drawer, so one row here serves both. Matches the row metrics
            of "Back to App" below rather than introducing a new spacing. */}
        <div className={`flex items-center gap-3 py-3 ${collapsed ? "px-0 justify-center" : "px-6 justify-between"}`}>
          {!collapsed && <span className="text-xs font-medium text-muted-strong">Dark mode</span>}
          <ThemeSwitch iconOnly={collapsed} />
        </div>

        <a
          href={websiteUrl || "/"}
          title={collapsed ? "Back to App" : undefined}
          className={`flex items-center gap-3 py-3 border-t border-subtle text-muted-strong hover:text-foreground hover:bg-surface-raised transition-colors ${collapsed ? "px-0 justify-center" : "px-6"}`}
        >
          <ArrowLeft className="w-[16px] h-[16px] flex-shrink-0" />
          {!collapsed && <span className="text-xs font-medium">Back to App</span>}
        </a>

        {!collapsed && (
          <div className="px-6 py-2">
            <span className="text-[10px] text-muted font-medium tabular-nums">{process.env.NEXT_PUBLIC_APP_VERSION}</span>
          </div>
        )}
      </div>
    </aside>
  );
}

function AdminTopBar({
  collapsed,
  onToggleCollapse,
  unreadCount,
  onOpenNotifications,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  unreadCount: number;
  onOpenNotifications: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const activeItem = adminNavItems.find((item) => isNavItemActive(item, pathname));

  const matches = query.trim()
    ? adminNavItems.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8)
    : adminNavItems.slice(0, 8);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  const goTo = (href: string) => {
    router.push(href);
    setQuery("");
    setOpen(false);
  };

  return (
    <header className="hidden lg:flex items-center gap-4 px-6 h-14 flex-shrink-0 bg-background border-b border-border">
      <button
        onClick={onToggleCollapse}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="flex items-center justify-center w-9 h-9 rounded-lg text-muted-strong hover:text-foreground hover:bg-card transition-colors flex-shrink-0 cursor-pointer"
      >
        <PanelLeft className="w-[18px] h-[18px]" />
      </button>

      <div className="flex items-center gap-1.5 text-sm flex-shrink-0">
        <span className="text-muted">Admin</span>
        <span className="text-muted">/</span>
        <span className="font-semibold text-foreground">{activeItem?.label ?? (pathname.startsWith("/admin/account") ? "Account & security" : "")}</span>
      </div>

      <div ref={ref} className="relative flex-1 max-w-md mx-auto">
        <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) goTo(matches[0].href); if (e.key === "Escape") setOpen(false); }}
          placeholder="Jump to a page..."
          className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-raised border border-border text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-all"
        />
        {open && matches.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-background border border-border rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.12)] overflow-hidden z-20 py-1">
            {matches.map((item) => (
              <button
                key={item.href}
                onClick={() => goTo(item.href)}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
              >
                <item.icon className="w-4 h-4 text-muted flex-shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                <CornerDownLeft className="w-3 h-3 text-muted flex-shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        <Link
          href="/admin/notifications"
          onClick={onOpenNotifications}
          aria-label="Notifications"
          className="relative flex items-center justify-center w-9 h-9 rounded-lg text-muted-strong hover:text-foreground hover:bg-card transition-colors"
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-accent-strong" />
          )}
        </Link>
        <ThemeSwitch iconOnly />
      </div>
    </header>
  );
}

type AuthState =
  | { status: "loading" }
  | { status: "out"; websiteUrl: string; ended: boolean }
  | { status: "in"; websiteUrl: string; user: AdminSessionUser };

/** Asks the server who is signed in to the admin, and asks again when the tab comes back. */
function useAdminAuth() {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/auth/session", { cache: "no-store" });
      const data = await res.json();
      if (data.state === "signed-in") setState({ status: "in", websiteUrl: data.websiteUrl ?? "", user: data.user });
      else setState((prev) => ({ status: "out", websiteUrl: data.websiteUrl ?? "", ended: prev.status === "in" }));
    } catch {
      // offline: keep whatever the screen already shows
    }
  }, []);

  useEffect(() => {
    refresh();
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(refresh, 60_000);
    return () => { document.removeEventListener("visibilitychange", onVisible); clearInterval(timer); };
  }, [refresh]);

  return { state, refresh };
}

const REMINDER_KEY = "albiz-admin-two-step-reminder";

/** A small, dismissible line for admins who have not turned two-step verification on. Nothing forces it. */
function TwoStepReminder() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const until = Number(localStorage.getItem(REMINDER_KEY) ?? 0);
    setHidden(until > Date.now());
  }, []);
  if (hidden) return null;
  return (
    <div className="mx-4 mt-4 sm:mx-6 flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm" role="note">
      <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0 text-accent-strong" />
      <p className="flex-1 text-muted-strong">
        Add a second step to protect your admin account.{" "}
        <Link href="/admin/account" className="font-semibold text-accent-strong hover:underline">Turn on two-step verification</Link>
      </p>
      <button
        onClick={() => { localStorage.setItem(REMINDER_KEY, String(Date.now() + 7 * 24 * 3600_000)); setHidden(true); }}
        className="text-muted hover:text-foreground cursor-pointer"
        aria-label="Dismiss for 7 days"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, refresh } = useAdminAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [startOnForgot, setStartOnForgot] = useState(false);
  const [notice, setNotice] = useState<SignInNotice>(null);

  const signedIn = state.status === "in";

  // Shared between the sidebar's "Notifications" nav item and the top bar's
  // bell icon, so both reflect the same count from a single poll instead of
  // fetching independently.
  useEffect(() => {
    if (!signedIn) return;
    const fetchUnread = async () => {
      try {
        const res = await fetch("/api/admin/notifications");
        const text = await res.text();
        if (!text) return;
        const data = JSON.parse(text);
        setUnreadCount(data.unreadCount ?? 0);
      } catch { }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, [signedIn]);

  // Block admin access from native mobile app
  useEffect(() => {
    if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
      router.replace('/');
    }
  }, [router]);

  // What the address says: `?reset=done` after a new password, `?forgot=1` from an expired link.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "done") setNotice("reset-done");
    if (params.get("forgot") === "1") setStartOnForgot(true);
    if (params.has("reset") || params.has("forgot")) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const handleSignOut = async () => {
    try {
      await fetch("/api/admin/auth/sign-out", { method: "POST" });
    } catch { }
    await refresh();
  };

  // The password-reset page brings its own screen and needs no sign-in.
  if (pathname.startsWith("/admin/reset-password")) return <>{children}</>;

  if (state.status === "loading") return null;

  if (state.status === "out") {
    return (
      <AdminSignIn
        websiteUrl={state.websiteUrl}
        notice={state.ended ? "ended" : notice}
        startOnForgot={startOnForgot}
        onSignedIn={() => refresh()}
      />
    );
  }

  const adminUser: AdminUser = { id: state.user.id, name: state.user.name, email: state.user.email, role: state.user.role };
  const sessionValue = { user: state.user, websiteUrl: state.websiteUrl, signOut: handleSignOut, refresh };

  return (
    <AdminSessionContext.Provider value={sessionValue}>
    <div className="h-dvh min-h-0 overflow-hidden flex flex-col bg-surface-raised">
      {/* Mobile header — only visible below lg breakpoint */}
      <header className="lg:hidden flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 bg-background border-b border-border flex-shrink-0">
        <button
          onClick={() => setDrawerOpen(true)}
          className="p-1.5 rounded-lg text-muted-strong hover:text-foreground hover:bg-card transition-colors"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <AlbizLogo size={28} />
        <span className="text-sm font-medium text-muted">Admin</span>
        {/* ml-auto pins it to the trailing edge — this header had no right-hand
            content, so nothing shifts. Saves opening the drawer to reach it. */}
        <ThemeSwitch className="ml-auto" />
      </header>

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Desktop sidebar */}
        <div className="hidden lg:flex">
          <AdminSidebar
            user={adminUser}
            onSignOut={handleSignOut}
            collapsed={sidebarCollapsed}
            unreadCount={unreadCount}
            onOpenNotifications={() => setUnreadCount(0)}
          />
        </div>

        {/* Mobile slide-in drawer */}
        {drawerOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/30 lg:hidden"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="fixed inset-y-0 left-0 z-50 lg:hidden">
              <AdminSidebar
                user={adminUser}
                onSignOut={handleSignOut}
                onClose={() => setDrawerOpen(false)}
                unreadCount={unreadCount}
                onOpenNotifications={() => setUnreadCount(0)}
              />
            </div>
          </>
        )}

        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <AdminTopBar
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
            unreadCount={unreadCount}
            onOpenNotifications={() => setUnreadCount(0)}
          />
          <main className="flex-1 min-w-0 w-full overflow-y-auto overscroll-y-contain">
            {pathname === "/admin/analytics" && !state.user.twoFactorEnabled && <TwoStepReminder />}
            {children}
          </main>
        </div>
      </div>
    </div>
    </AdminSessionContext.Provider>
  );
}

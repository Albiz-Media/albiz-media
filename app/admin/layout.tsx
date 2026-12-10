"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { SessionProvider, signIn as nextAuthSignIn, signOut as nextAuthSignOut, useSession } from "next-auth/react";
import { Capacitor } from "@capacitor/core";
import { motion, AnimatePresence } from "framer-motion";
import { Users, FileText, ShieldCheck, Newspaper, BarChart3, Megaphone, Mail, KeyRound, Settings, UserCheck, ArrowLeft, ShieldOff, Eye, EyeOff, Loader2, LogOut, Bell, PenLine, Activity, SendHorizonal, Clapperboard, Music, Menu, X, Globe, ChevronDown, PanelLeft, Search, CornerDownLeft, type LucideIcon } from "lucide-react";
import { AlbizLogo, VerifiedBadge } from "./admin-components";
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

        <Link
          href="/"
          title={collapsed ? "Back to App" : undefined}
          className={`flex items-center gap-3 py-3 border-t border-subtle text-muted-strong hover:text-foreground hover:bg-surface-raised transition-colors ${collapsed ? "px-0 justify-center" : "px-6"}`}
        >
          <ArrowLeft className="w-[16px] h-[16px] flex-shrink-0" />
          {!collapsed && <span className="text-xs font-medium">Back to App</span>}
        </Link>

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
        <span className="font-semibold text-foreground">{activeItem?.label ?? ""}</span>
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

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Shared between the sidebar's "Notifications" nav item and the top bar's
  // bell icon, so both reflect the same count from a single poll instead of
  // fetching independently.
  useEffect(() => {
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
  }, []);

  // Block admin access from native mobile app
  useEffect(() => {
    if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
      router.replace('/');
    }
  }, [router]);

  const userRole = (session?.user as any)?.role;
  const authed = status === "authenticated" && userRole === "ADMIN";
  const checking = status === "loading";

  const adminUser: AdminUser | null = authed && session?.user ? {
    id: (session.user as any).id,
    name: session.user.name ?? "",
    email: session.user.email ?? "",
    role: userRole
  } : null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await nextAuthSignIn("credentials", { redirect: false, email, password });
      if (res?.error) {
        setError(res.error);
      } else {
        // Successful login will automatically update the session
      }
    } catch {
      setError("Connection error — try again");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      const { getFirebaseAuth } = await import("@/lib/firebase-client");
      await getFirebaseAuth().signOut();
    } catch (err) { }
    await nextAuthSignOut({ callbackUrl: "/", redirect: true });
  };

  if (checking) return null;

  if (!authed) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-surface-raised px-4 py-6 sm:px-6">
        <div className="w-full max-w-sm">
          <div className="flex justify-center mb-6"><AlbizLogo size={40} /></div>
          <div className="bg-background rounded-2xl shadow-[0_2px_8px_rgba(0,0,0,0.06)] p-6">
            <div className="w-12 h-12 rounded-full bg-[#FFF0F0] flex items-center justify-center mx-auto mb-4">
              <ShieldOff className="w-6 h-6 text-accent" />
            </div>
            <h2 className="text-lg font-semibold text-center text-foreground mb-1">Admin access</h2>
            <p className="text-xs text-muted text-center mb-5">Sign in with an admin account</p>

            <form onSubmit={handleSignIn} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-strong block mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError(""); }}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-raised border border-border text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-all"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-strong block mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={e => { setPassword(e.target.value); setError(""); }}
                    placeholder="Enter your password"
                    className="w-full px-3 py-2.5 rounded-lg bg-surface-raised border border-border text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-all pr-10"
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-muted-strong">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {error && <p className="text-xs text-accent text-center">{error}</p>}
              <button
                type="submit"
                disabled={loading || !email.trim() || !password.trim()}
                className="w-full py-2.5 rounded-lg bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign in
              </button>
            </form>
          </div>

          <div className="text-center mt-4">
            <Link href="/" className="text-sm text-muted hover:text-foreground transition-colors">Back to app</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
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
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

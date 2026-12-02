"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { SessionProvider, signIn as nextAuthSignIn, signOut as nextAuthSignOut, useSession } from "next-auth/react";
import { Capacitor } from "@capacitor/core";
import { LayoutDashboard, Users, FileText, ShieldCheck, Newspaper, BarChart3, Megaphone, Mail, KeyRound, Settings, UserCheck, ArrowLeft, ShieldOff, Eye, EyeOff, Loader2, LogOut, Bell, PenLine, Activity, SendHorizonal, Clapperboard, Music, Menu, X, Globe } from "lucide-react";
import { AlbizLogo } from "./admin-components";
import { ThemeSwitch } from "@/app/components/ThemeSwitch";

const adminNavItems = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/admin" },
  { icon: Users, label: "Users", href: "/admin/users" },
  { icon: FileText, label: "Content Manager", href: "/admin/content" },
  { icon: ShieldCheck, label: "Approvals", href: "/admin/approvals" },
  { icon: Newspaper, label: "News & Editorial", href: "/admin/news" },
  { icon: BarChart3, label: "Analytics", href: "/admin/analytics" },
  { icon: Megaphone, label: "Ads", href: "/admin/ads" },
  { icon: UserCheck, label: "Authors", href: "/admin/authors" },
  { icon: PenLine, label: "Editors", href: "/admin/editors" },
  { icon: Clapperboard, label: "Uploaders", href: "/admin/uploaders" },
  { icon: Music, label: "Music Library", href: "/admin/music" },
  { icon: Activity, label: "System Tasks", href: "/admin/jobs" },
  { icon: KeyRound, label: "Roles", href: "/admin/roles" },
  { icon: Mail, label: "Emails", href: "/admin/emails" },
  { icon: SendHorizonal, label: "Broadcasts", href: "/admin/campaigns" },
  { icon: Bell, label: "Notifications", href: "/admin/notifications" },
  { icon: Globe, label: "Domains", href: "/admin/domains" },
  { icon: Settings, label: "Settings", href: "/admin/settings" },
];

interface AdminUser { id: number; name: string; email: string; role: string; }

function AdminSidebar({
  user,
  onSignOut,
  onClose,
}: {
  user: AdminUser | null;
  onSignOut: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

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

  return (
    <aside className="flex w-64 h-full flex-col bg-background border-r border-border flex-shrink-0">
      {/* Logo */}
      <div className="px-6 pt-6 pb-4 flex items-center gap-3 flex-shrink-0">
        <AlbizLogo size={32} />
        <span className="text-muted text-sm font-medium">Admin</span>
        {onClose && (
          <button
            onClick={onClose}
            className="ml-auto p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-card transition-colors lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
        {adminNavItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href));
          const isExactDashboard = item.href === "/admin" && pathname === "/admin";
          const active = isExactDashboard || (item.href !== "/admin" && isActive);

          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => { if (item.label === "Notifications") setUnreadCount(0); onClose?.(); }}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${active
                  ? "bg-subtle text-foreground border-l-2 border-accent"
                  : "text-muted-strong hover:text-foreground hover:bg-surface-raised border-l-2 border-transparent"
                }`}
            >
              <div className="relative flex-shrink-0">
                <item.icon className="w-[18px] h-[18px]" />
                {item.label === "Notifications" && unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] rounded-full bg-accent-strong text-white text-[11px] font-bold flex items-center justify-center px-0.5 leading-none">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </div>
              <span className="text-sm font-medium">{item.label}</span>
              {item.label === "Notifications" && unreadCount > 0 && (
                <span className="ml-auto text-[10px] font-semibold text-accent">{unreadCount}</span>
              )}
            </Link>
          );
        })}

      </nav>

      {/* Footer — user info + actions */}
      <div className="flex-shrink-0 border-t border-border">
        {/* Dark mode. This aside is rendered for both the desktop rail and the
            mobile drawer, so one row here serves both. Matches the row metrics
            of "Back to App" below rather than introducing a new spacing. */}
        <div className="flex items-center justify-between gap-3 px-6 py-3">
          <span className="text-xs font-medium text-muted-strong">Dark mode</span>
          <ThemeSwitch />
        </div>

        <Link
          href="/"
          className="flex items-center gap-3 px-6 py-3 border-t border-subtle text-muted-strong hover:text-foreground hover:bg-surface-raised transition-colors"
        >
          <ArrowLeft className="w-[16px] h-[16px] flex-shrink-0" />
          <span className="text-xs font-medium">Back to App</span>
        </Link>

        <div className="px-6 py-2">
          <span className="text-[10px] text-muted font-medium tabular-nums">{process.env.NEXT_PUBLIC_APP_VERSION}</span>
        </div>

        {user && (
          <div className="px-4 pb-4 pt-1">
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-surface-raised border border-subtle">
              {/* Avatar initial */}
              <div className="w-8 h-8 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
                <span className="text-xs font-semibold text-accent">
                  {user.name.charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">{user.name}</p>
                <p className="text-[10px] text-muted truncate">{user.email}</p>
              </div>
              <button
                onClick={onSignOut}
                title="Sign out"
                className="p-1.5 rounded-lg text-muted hover:text-accent hover:bg-[#FFF0F0] transition-colors cursor-pointer flex-shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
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

            <div className="mt-4 space-y-1.5">
              <button type="button" onClick={() => { setEmail("support@tecnots.com"); setPassword("C0mplex@#408"); setError(""); }} className="w-full px-3 py-2.5 rounded-lg bg-surface-raised border border-border hover:border-foreground/20 transition-all cursor-pointer text-left">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-foreground font-medium">support@tecnots.com</p>
                  <span className="text-[10px] font-semibold text-foreground bg-border px-1.5 py-0.5 rounded">ADMIN</span>
                </div>
              </button>
              <button type="button" onClick={() => { setEmail("author@demo.albiz.com"); setPassword("demo123"); setError(""); }} className="w-full px-3 py-2.5 rounded-lg bg-surface-raised border border-border hover:border-[#8B5CF6]/30 transition-all cursor-pointer text-left">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-foreground font-medium">author@demo.albiz.com</p>
                  <span className="text-[10px] font-semibold text-[#8B5CF6] bg-[#F5F3FF] px-1.5 py-0.5 rounded">AUTHOR</span>
                </div>
              </button>
            </div>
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
          <AdminSidebar user={adminUser} onSignOut={handleSignOut} />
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
              />
            </div>
          </>
        )}

        <main className="flex-1 min-w-0 w-full overflow-y-auto overscroll-y-contain">
          {children}
        </main>
      </div>
    </div>
  );
}

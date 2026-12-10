"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { LayoutDashboard, Video, Settings, ArrowLeft, Loader2, Plus, BarChart2 } from "lucide-react";
import { AlbizLogo } from "@/app/lib/shared-components";
import { Avatar } from "@/app/components/Avatar";
import { ShortsContext, type ShortsUser } from "./context";

const navItems = [
  { label: "Overview",   href: "/uploader",          icon: LayoutDashboard, exact: true },
  { label: "My Shorts",  href: "/uploader/my-shorts", icon: Video },
  { label: "Analytics",  href: "/uploader/analytics", icon: BarChart2 },
  { label: "Settings",   href: "/uploader/settings",  icon: Settings },
];

export default function UploaderLayout({ children }: { children: React.ReactNode }) {
  const pathname  = usePathname();
  const { data: session, status } = useSession();

  const loading      = status === "loading";
  const userRole     = (session?.user as any)?.role;
  const isAuthorized = status === "authenticated" &&
    (userRole === "UPLOADER" || userRole === "ADMIN");

  const user: ShortsUser | null = isAuthorized && session?.user ? {
    id:     (session.user as any).id,
    name:   session.user.name ?? "",
    handle: (session.user as any).handle,
    role:   userRole,
    avatar: (session.user as any).avatar,
  } : null;

  if (loading || !isAuthorized) {
    return (
      <div className="h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-5 h-5 text-muted animate-spin" />
      </div>
    );
  }

  return (
    <ShortsContext.Provider value={{ user, loading }}>
      <div className="h-dvh min-h-0 bg-background flex flex-col lg:flex-row overflow-hidden">
        <header className="lg:hidden shrink-0 bg-background border-b border-subtle pt-safe">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2"><AlbizLogo size={26} /><span className="text-xs font-semibold text-muted">Uploader</span></div>
            <Link href="/uploader/create" className="min-h-10 shrink-0 inline-flex items-center gap-1.5 px-3 rounded-full bg-accent-strong text-white text-xs font-medium"><Plus className="w-3.5 h-3.5" />New short</Link>
          </div>
          <nav aria-label="Uploader navigation" className="flex gap-1 overflow-x-auto scrollbar-none px-3 pb-2">
            {navItems.map(item => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
              return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`min-h-10 shrink-0 inline-flex items-center gap-2 px-3 rounded-full text-xs font-medium ${active ? "bg-card text-foreground" : "text-muted hover:bg-surface-raised"}`}><item.icon className="w-4 h-4" />{item.label}</Link>;
            })}
          </nav>
        </header>
        {/* Sidebar */}
        <aside className="hidden lg:flex lg:w-52 flex-shrink-0 flex-col border-r border-subtle py-6">
          <div className="px-5 mb-8">
            <AlbizLogo size={30} />
            <p className="text-[10px] font-semibold text-muted uppercase tracking-widest mt-1.5">Uploader</p>
          </div>

          <div className="px-4 mb-6">
            <Link
              href="/uploader/create"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors"
            >
              <Plus className="w-4 h-4 flex-shrink-0" />
              New short
            </Link>
          </div>

          <nav className="flex flex-col gap-0.5 px-2">
            {navItems.map(item => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                    active
                      ? "bg-card text-foreground font-medium"
                      : "text-muted hover:bg-surface-raised hover:text-foreground"
                  }`}
                >
                  <item.icon className="w-4 h-4 flex-shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex-1" />

          <div className="px-4 space-y-3">
            {user && (
              <div className="flex items-center gap-2.5">
                <Avatar src={user.avatar} name={user.name} size={28} className="bg-subtle" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">{user.name}</p>
                  <p className="text-[10px] text-muted truncate">@{user.handle}</p>
                </div>
              </div>
            )}
            <Link
              href="/"
              className="flex items-center gap-2 text-xs text-muted hover:text-muted-strong transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to feed
            </Link>
          </div>
        </aside>

        <main className="flex-1 min-h-0 min-w-0 overflow-y-auto bg-background">
          {children}
        </main>
      </div>
    </ShortsContext.Provider>
  );
}

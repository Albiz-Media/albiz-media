"use client";

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { AppToaster } from "./components/AppToaster";
import { BanGuard } from "./components/BanGuard";
import { NoticeToast } from "./components/NoticeToast";
import { HostContext } from "./lib/contexts";

/**
 * UX-20.
 *
 * `session` is resolved on the server in app/layout.tsx and handed to
 * SessionProvider here. That is the whole point of this change: with the
 * session already in hand, `useSession()` never reports "loading" on the first
 * render, so the three full-screen gates in the member shell have nothing to
 * wait for. Previously every member route discarded its server rendering and
 * showed a pulsing logo until a client-side session round trip finished.
 *
 * `isCustomDomain` is likewise decided from the request Host header rather than
 * from `window.location` in an effect.
 */
export function Providers({
  children,
  session,
  isCustomDomain = false,
}: {
  children: React.ReactNode;
  session: Session | null;
  isCustomDomain?: boolean;
}) {
  return (
    <SessionProvider session={session}>
      <HostContext.Provider value={{ isCustomDomain }}>
        <BanGuard />
        <NoticeToast />
        <AppToaster />
        {children}
      </HostContext.Provider>
    </SessionProvider>
  );
}

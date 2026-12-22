"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { showToast } from "@/app/lib/capacitor";

// One-time messages that follow a sign-in or a sign-out, even across a full page load.
// The server leaves the first in a cookie, the settings page leaves the second here.
export const NOTICE_KEY = "albiz_notice";

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function NoticeToast() {
  const { data } = useSession();
  const userId = (data?.user as { id?: number } | undefined)?.id ?? null;

  useEffect(() => {
    if (/(?:^|; )albiz_notice=deletion-cancelled/.test(document.cookie)) {
      document.cookie = "albiz_notice=; Max-Age=0; Path=/";
      showToast("Welcome back", { description: "Your account will not be deleted." });
    }
    const pending = sessionStorage.getItem(NOTICE_KEY);
    if (pending?.startsWith("deletion-scheduled:")) {
      sessionStorage.removeItem(NOTICE_KEY);
      showToast("Deletion scheduled", {
        description: `Your account will be deleted on ${longDate(pending.slice("deletion-scheduled:".length))}.`,
      });
    }
  }, [userId]);

  return null;
}

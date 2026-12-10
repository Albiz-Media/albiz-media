import { describe, it, expect } from "vitest";
import { bottomNavEntries, navItems } from "@/app/lib/data";

// UX-31: these guard the single source of truth the mobile bottom nav, the
// swipe order and the drawer's exclusion list all derive from. The bug this
// replaced was a hardcoded exclusion list that only matched one role.

function labels(opts: { isCircle: boolean; isSignedIn: boolean }) {
  return bottomNavEntries(opts).map(entry => entry.label);
}

describe("bottomNavEntries", () => {
  it("gives a Circle member Home, Explore, Messages and Profile", () => {
    expect(labels({ isCircle: true, isSignedIn: true })).toEqual([
      "Activities",
      "Explore",
      "Messages",
      "Profile",
    ]);
  });

  it("gives a NORMAL member Circle, Shorts and Saved instead of Messages", () => {
    expect(labels({ isCircle: false, isSignedIn: true })).toEqual([
      "Activities",
      "Explore",
      "Circle",
      "Shorts",
      "Saved",
      "Profile",
    ]);
  });

  it("drops the signed-in-only destinations for an anonymous visitor", () => {
    const anon = labels({ isCircle: false, isSignedIn: false });
    expect(anon).toEqual(["Activities", "Explore", "Circle", "Shorts", "Profile"]);
    expect(anon).not.toContain("Saved");
    expect(anon).not.toContain("Messages");
  });

  it("uses the handle-based profile path when one is given", () => {
    const entries = bottomNavEntries({ isCircle: true, isSignedIn: true, profileHref: "/jess" });
    expect(entries.at(-1)).toEqual({ label: "Profile", href: "/jess" });
  });

  it("falls back to /profile when no handle exists", () => {
    const entries = bottomNavEntries({ isCircle: false, isSignedIn: true });
    expect(entries.at(-1)).toEqual({ label: "Profile", href: "/profile" });
  });

  it("only ever names items that exist in navItems", () => {
    const known = new Set(navItems.map(item => item.label));
    for (const isCircle of [true, false]) {
      for (const isSignedIn of [true, false]) {
        for (const label of labels({ isCircle, isSignedIn })) {
          expect(known).toContain(label);
        }
      }
    }
  });

  it("keeps hrefs consistent with navItems for every shared label", () => {
    const hrefByLabel = new Map(navItems.map(item => [item.label, item.href]));
    for (const entry of bottomNavEntries({ isCircle: false, isSignedIn: true })) {
      expect(entry.href).toBe(hrefByLabel.get(entry.label));
    }
  });

  it("leaves a NORMAL member no duplicate between drawer and bottom nav", () => {
    // Mirrors the drawer's filter in app/(main)/layout.tsx.
    const inBottomNav = new Set(labels({ isCircle: false, isSignedIn: true }));
    const drawer = navItems
      .filter(item => !inBottomNav.has(item.label))
      .filter(item => item.label !== "Analytics" && item.label !== "Messages")
      .map(item => item.label);

    expect(drawer).toEqual(["Notifications", "Settings"]);
    for (const label of drawer) expect(inBottomNav.has(label)).toBe(false);
  });
});

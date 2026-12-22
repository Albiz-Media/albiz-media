import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: async ({ where }: any) => (where.handle === "taken_name" ? { id: 99 } : null) } } }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string) => v } }));

import { RESERVED_HANDLES, handleAvailability } from "./profile-edit";

function topLevelPages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    // Dot folders (`.well-known`) can never be a username: a username has no dot.
    .filter((entry) => entry.isDirectory() && !/^[([_.]/.test(entry.name))
    .map((entry) => entry.name.toLowerCase());
}

describe("usernames", () => {
  it("can never take the name of a website page (every top-level route folder is reserved)", () => {
    const app = path.resolve(__dirname, "../../app");
    const pages = [...topLevelPages(app), ...topLevelPages(path.join(app, "(main)"))];
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) expect(RESERVED_HANDLES.has(page), page).toBe(true);
  });

  it("are checked for shape, reserved names and owners", async () => {
    expect(await handleAvailability("ab", 1)).toEqual({ available: false, reason: "invalid" });
    expect(await handleAvailability("has space", 1)).toEqual({ available: false, reason: "invalid" });
    expect(await handleAvailability("Explore", 1)).toEqual({ available: false, reason: "reserved" });
    expect(await handleAvailability("taken_name", 1)).toEqual({ available: false, reason: "taken" });
    expect(await handleAvailability("taken_name", 99)).toEqual({ available: true, reason: null });
    expect(await handleAvailability("Maya_2026", 1)).toEqual({ available: true, reason: null });
  });
});

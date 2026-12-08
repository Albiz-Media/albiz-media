import { describe, it, expect } from "vitest";
import { canAccessBlob } from "./blob-access";

const member = { id: 5, role: "NORMAL" };

describe("canAccessBlob", () => {
  it("allows a user their own files", () => {
    expect(canAccessBlob(member, "users/5/posts/a.jpg")).toBe(true);
  });

  it.each([
    "users/6/posts/a.jpg",
    "users/55/posts/a.jpg",
    "circle-upgrade/6/document.pdf",
    "users/5/../6/posts/a.jpg",
    "users/5/..\\6\\a.jpg",
  ])("refuses %s", (name) => {
    expect(canAccessBlob(member, name)).toBe(false);
  });

  it("allows an admin any file", () => {
    expect(canAccessBlob({ id: 1, role: "ADMIN" }, "circle-upgrade/6/document.pdf")).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { UserRole } from "@prisma/client";
import { USER_ROLES } from "@/app/lib/contexts";

// The member UI branches on `userRole` string comparisons. UPLOADER existed in
// the Prisma enum and in issued sessions but was missing from UserRoleType, so
// `userRole === "UPLOADER"` was a type error, no sidebar branch could be
// written for it, and signed-in uploaders fell through to the signed-out
// chrome. This test makes that drift fail in CI instead of in the UI.

describe("UserRoleType", () => {
  it("covers every role the database can issue", () => {
    const schemaRoles = Object.keys(UserRole).sort();
    const uiRoles = [...USER_ROLES].sort();
    expect(uiRoles).toEqual(schemaRoles);
  });

  it("names no role the database does not have", () => {
    for (const role of USER_ROLES) {
      expect(Object.keys(UserRole)).toContain(role);
    }
  });
});

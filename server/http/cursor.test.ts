import { describe, expect, it } from "vitest";
import { ApiError } from "./errors";
import { afterKeyset, decodeCursor, encodeCursor } from "./cursor";

describe("cursor", () => {
  it("round-trips a position and builds the 'after' filter", () => {
    const at = new Date("2026-12-14T10:00:00.000Z");
    const cursor = encodeCursor({ at, id: 42 });
    expect(decodeCursor(cursor)).toEqual({ at, id: 42 });
    expect(afterKeyset({ at, id: 42 })).toEqual({ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: 42 } }] });
    expect(decodeCursor(undefined)).toBeNull();
    expect(afterKeyset(null)).toEqual({});
  });

  it("refuses a cursor that was changed or made up", () => {
    const cursor = encodeCursor({ at: new Date(), id: 1 });
    const [payload] = cursor.split(".");
    const forged = Buffer.from(JSON.stringify({ t: new Date().toISOString(), i: 999 })).toString("base64url");
    expect(() => decodeCursor(`${forged}.${cursor.split(".")[1]}`)).toThrow(ApiError);
    expect(() => decodeCursor(`${payload}.wrong`)).toThrow(ApiError);
    expect(() => decodeCursor("nonsense")).toThrow(ApiError);
  });
});

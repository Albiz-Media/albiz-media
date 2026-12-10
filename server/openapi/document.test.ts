import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "./document";

const ROUTES = path.resolve(__dirname, "../../app/api/mobile/v1");

describe("mobile API contract", () => {
  // After a deliberate change, update the file with: pnpm openapi:generate
  it("matches openapi/mobile-v1.json", async () => {
    const text = `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
    await expect(text).toMatchFileSnapshot("../../openapi/mobile-v1.json");
  });

  it("describes every mobile route", () => {
    const routes = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith("route.ts"))
      .map((file) => {
        const folder = path.dirname(file).split(path.sep).join("/");
        return `/api/mobile/v1/${folder.replace(/\[(\w+)\]/g, "{$1}")}`;
      });

    expect(Object.keys(buildOpenApiDocument().paths ?? {}).sort()).toEqual(routes.sort());
  });
});

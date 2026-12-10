import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { AppConfigSchema } from "@/server/schemas/app-config";
import { ClientInfoHeadersSchema, ErrorResponseSchema, dataResponse } from "@/server/schemas/common";
import type { z } from "@/server/schemas/zod";

const json = (description: string, schema: z.ZodType) => ({
  description,
  content: { "application/json": { schema } },
});

/** The contract of the mobile API, built from the same schemas the routes use. */
export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  registry.registerPath({
    method: "get",
    path: "/api/mobile/v1/config",
    operationId: "getAppConfig",
    tags: ["App"],
    summary: "Minimum and latest app builds per platform",
    request: { headers: ClientInfoHeadersSchema },
    responses: {
      200: json("Release rules", dataResponse(AppConfigSchema)),
      500: json("Unexpected error", ErrorResponseSchema),
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Albiz Mobile API", version: "1.0.0" },
  });
}

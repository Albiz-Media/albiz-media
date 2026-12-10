import { ERROR_CODES } from "@/server/http/errors";
import { z } from "./zod";

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      fields: z.record(z.string(), z.string()).optional(),
      requestId: z.string(),
    }),
  })
  .openapi("ErrorResponse");

export const ClientInfoHeadersSchema = z.object({
  "X-Client-Info": z.string().optional().openapi({
    description: "Sent by the app on every request.",
    example: "app=Albiz; v=1.0.0; build=5; platform=ios; os=18.7; model=iPhone 15 Pro",
  }),
});

/** Every successful response wraps its content in `data`. */
export const dataResponse = <S extends z.ZodType>(schema: S) => z.object({ data: schema });

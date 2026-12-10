import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// Import `z` from here, so every schema can be described in the OpenAPI file.
extendZodWithOpenApi(z);

export { z };

/**
 * Serialises structured data for a <script type="application/ld+json"> block.
 *
 * JSON.stringify leaves "<" as is, so user text containing "</script>" would end
 * the block and run as markup. "<" is the same character to a JSON parser
 * but is inert to the HTML parser.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

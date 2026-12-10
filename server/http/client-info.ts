// The app describes itself on every request, in one header:
//   X-Client-Info: app=Albiz; v=1.0.0; build=5; platform=ios; os=18.7; model=iPhone 15 Pro

export type Platform = "ios" | "android";

export type ClientInfo = {
  app: string | null;
  version: string | null;
  /** Whole number that grows with every release. Used for the update check. */
  build: number | null;
  platform: Platform | null;
  os: string | null;
  model: string | null;
};

const MAX_HEADER_LENGTH = 512;
const MAX_VALUE_LENGTH = 64;

export function parseClientInfo(header: string | null): ClientInfo | null {
  if (!header || header.length > MAX_HEADER_LENGTH) return null;

  const values = new Map<string, string>();
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    const value = part.slice(separator + 1).trim().slice(0, MAX_VALUE_LENGTH);
    if (value) values.set(part.slice(0, separator).trim().toLowerCase(), value);
  }
  if (values.size === 0) return null;

  const platform = values.get("platform")?.toLowerCase();
  const build = values.get("build");

  return {
    app: values.get("app") ?? null,
    version: values.get("v") ?? null,
    build: build && /^\d{1,9}$/.test(build) ? Number(build) : null,
    platform: platform === "ios" || platform === "android" ? platform : null,
    os: values.get("os") ?? null,
    model: values.get("model") ?? null,
  };
}

import type { Metadata } from "next";
import { Urbanist } from "next/font/google";
import "./globals.css";

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const APP_URL = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "Albiz — Where Ideas Meet Influence",
    template: "%s | Albiz",
  },
  description:
    "Albiz is the platform for thinkers, builders, and creators. Follow the people shaping technology, business, and culture. Join the Circle.",
  keywords: ["Albiz", "social platform", "tech news", "startup community", "business insights", "India tech", "Circle"],
  authors: [{ name: "Albiz Media", url: APP_URL }],
  creator: "Albiz Media",
  publisher: "Albiz Media",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: APP_URL,
    siteName: "Albiz",
    title: "Albiz — Where Ideas Meet Influence",
    description:
      "Follow thinkers, builders, and creators shaping technology, business, and culture. Join the Albiz Circle.",
    images: [{ url: "/og-default.png", width: 1200, height: 630, alt: "Albiz" }],
  },
  twitter: {
    card: "summary_large_image",
    site: "@albizmedia",
    creator: "@albizmedia",
    title: "Albiz — Where Ideas Meet Influence",
    description: "Follow thinkers, builders, and creators shaping technology, business, and culture.",
    images: ["/og-default.png"],
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  alternates: { canonical: APP_URL },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
};

import { cookies, headers } from "next/headers";
import { auth } from "@/auth";
import { Providers } from "./providers";

/**
 * UX-20: decides, on the server, whether this request arrived on a custom
 * domain. Mirrors the allow-list the client effect used to apply, so behaviour
 * is unchanged — only the timing is. Native shells and IP hosts (Capacitor
 * dev) are never custom domains; the signed-in case is still handled in the
 * member shell, which is the only place that knows the session's shape.
 */
function resolveIsCustomDomain(host: string): boolean {
  if (!host) return false;
  const allowed = process.env.NEXT_PUBLIC_ALLOWED_DOMAINS?.split(",").map(d => d.trim())
    ?? ["localhost", "localhost:3000", "albizmedia.com", "www.albizmedia.com"];
  const hostname = host.split(":")[0];
  if (allowed.includes(host) || allowed.includes(hostname)) return false;
  if (hostname.endsWith(".vercel.app")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return false;
  return true;
}

/** UX-22: the theme the viewer chose, or light when they have not chosen. */
type Theme = "light" | "dark" | "system";

function resolveTheme(value: string | undefined): Theme {
  return value === "dark" || value === "system" ? value : "light";
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Resolving the session here is what lets SessionProvider hydrate with a
  // known value, so the member shell no longer has a "loading" state to gate
  // on. This makes rendering request-dynamic, which these routes already were:
  // every page reads per-user data, and the article route queries the database
  // in generateMetadata.
  const [session, headerList, cookieStore] = await Promise.all([auth(), headers(), cookies()]);
  const isCustomDomain = resolveIsCustomDomain(headerList.get("host") ?? "");

  // Resolving the theme on the server is what makes dark mode flash-free: the
  // first byte of HTML already carries the attribute the CSS selects on, so
  // there is no light frame before a client effect runs. Reading one more
  // request value changes nothing about caching — this layout is already
  // request-dynamic because of auth() and headers() above.
  const theme = resolveTheme(cookieStore.get("albiz-theme")?.value);

  return (
    <html lang="en" data-theme={theme}>
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      </head>
      <body className={`${urbanist.variable} antialiased`}>
        <Providers session={session} isCustomDomain={isCustomDomain}>
          {children}
        </Providers>
      </body>
    </html>
  );
}

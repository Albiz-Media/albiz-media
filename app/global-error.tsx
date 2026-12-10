"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html>
      <body style={{ background: "#fafafa", color: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100dvh", padding: "24px", fontFamily: "system-ui, sans-serif" }}>
        <main role="alert" style={{ width: "100%", maxWidth: "440px", border: "1px solid #e5e5e5", borderRadius: "16px", background: "#fff", padding: "32px", textAlign: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
          <h1 style={{ fontSize: "20px", fontWeight: 600, margin: "0 0 8px" }}>The app couldn’t load</h1>
          <p style={{ color: "#737373", fontSize: "14px", lineHeight: 1.5, margin: 0 }}>Something went wrong while starting the app. Try again or return to the home page.</p>
          {process.env.NODE_ENV === "development" && error.message && (
            <pre style={{ maxHeight: "144px", overflow: "auto", whiteSpace: "pre-wrap", textAlign: "left", borderRadius: "8px", background: "#fafafa", padding: "12px", color: "#525252", fontSize: "12px" }}>{error.message}</pre>
          )}
          {error.digest && <p style={{ color: "#a3a3a3", fontSize: "12px" }}>Error reference: {error.digest}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px", marginTop: "24px" }}>
            <button onClick={reset} style={{ fontSize: "14px", fontWeight: 600, color: "#fff", border: 0, padding: "10px 16px", borderRadius: "8px", background: "#F44444", cursor: "pointer" }}>Try again</button>
            <Link href="/" style={{ display: "inline-flex", alignItems: "center", fontSize: "14px", fontWeight: 600, color: "#525252", border: "1px solid #e5e5e5", padding: "10px 16px", borderRadius: "8px", textDecoration: "none" }}>Go to home</Link>
          </div>
        </main>
      </body>
    </html>
  );
}

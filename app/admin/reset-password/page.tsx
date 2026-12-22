"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminResetPassword } from "../auth-ui";

// The page the admin's reset email links to. It needs no sign-in: the one-time link is the proof.
function ResetPasswordScreen() {
  const token = useSearchParams().get("token");
  const [websiteUrl, setWebsiteUrl] = useState("");
  useEffect(() => {
    fetch("/api/admin/auth/session", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setWebsiteUrl(data.websiteUrl ?? ""))
      .catch(() => {});
  }, []);
  return <AdminResetPassword token={token} websiteUrl={websiteUrl} />;
}

export default function AdminResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordScreen />
    </Suspense>
  );
}

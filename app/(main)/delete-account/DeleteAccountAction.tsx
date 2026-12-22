"use client";

import { useContext } from "react";
import { useRouter } from "next/navigation";
import { AuthContext } from "@/app/lib/contexts";

export function DeleteAccountAction() {
  const { isSignedIn, openAuthModal } = useContext(AuthContext);
  const router = useRouter();

  return (
    <button
      onClick={() => (isSignedIn ? router.push("/settings?tab=0&delete=1") : openAuthModal("signin"))}
      className="w-full py-3 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors"
    >
      {isSignedIn ? "Delete my account" : "Sign in to delete my account"}
    </button>
  );
}

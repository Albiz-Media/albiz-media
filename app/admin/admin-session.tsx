"use client";

import { createContext, useContext } from "react";

/** Who is signed in to the admin (from the admin's own session, not the website's). */
export type AdminSessionUser = { id: number; name: string; email: string; role: string; twoFactorEnabled: boolean };

type Value = { user: AdminSessionUser; websiteUrl: string; signOut: () => void; /** Asks the server who is signed in again (after a change such as two-step). */ refresh: () => Promise<void> };

export const AdminSessionContext = createContext<Value | null>(null);

export function useAdminSession(): Value {
  const value = useContext(AdminSessionContext);
  if (!value) throw new Error("useAdminSession must be used inside the admin layout");
  return value;
}

/** The address of the public website (for links out of the admin); empty means "same host". */
export const websiteLink = (websiteUrl: string, path: string) => `${websiteUrl}${path}`;

import { prisma } from "@/lib/prisma";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

type AccountByEmail = { id: number; name: string; email: string; emailVerified: Date | null };

/**
 * Finds an account however the address was capitalised. Send any mail to the
 * returned `email`, never to the text that was typed.
 */
export async function findUserByEmail(email: string): Promise<AccountByEmail | null> {
  const normalized = normalizeEmail(email);
  const exact = await prisma.user.findUnique({
    where: { email: normalized },
    select: { id: true, name: true, email: true, emailVerified: true },
  });
  if (exact) return exact;

  // Accounts stored with capitals. Not ILIKE: `_` in an address is not a wildcard.
  const rows = await prisma.$queryRaw<AccountByEmail[]>`
    SELECT id, name, email, "emailVerified" FROM "User" WHERE lower(email) = ${normalized} LIMIT 1
  `;
  return rows[0] ?? null;
}

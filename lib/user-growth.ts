/**
 * Cumulative user growth for the admin dashboard, built from sign-ups per day
 * so that only one row per day is read, not one per user.
 */
import { prisma } from "@/lib/prisma";

export type DailySignups = { day: Date; count: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Verified sign-ups per calendar day, in the server's own time zone. */
export async function getDailySignups(): Promise<DailySignups[]> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const rows = await prisma.$queryRaw<{ day: string; count: number }[]>`
    SELECT to_char(("emailVerified" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS count
    FROM "User"
    WHERE "emailVerified" IS NOT NULL
    GROUP BY 1
    ORDER BY 1`;
  return rows.map(({ day, count }) => {
    const [y, m, d] = day.split("-").map(Number);
    return { day: new Date(y, m - 1, d), count };
  });
}

/** Daily points, or weekly once the history is longer than 60 days. `days` is oldest first. */
export function buildUserGrowthData(days: DailySignups[]): { points: { date: string; value: number }[]; granularity: "day" | "week" } {
  if (days.length === 0) return { points: [], granularity: "day" };

  const first = new Date(days[0].day);
  first.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const totalDays = Math.max(1, Math.ceil((today.getTime() - first.getTime()) / 86400000) + 1);
  const granularity: "day" | "week" = totalDays > 60 ? "week" : "day";
  const step = granularity === "week" ? 7 : 1;

  const points: { date: string; value: number }[] = [];
  let index = 0;
  let cumulative = 0;
  const cursor = new Date(first);

  while (cursor <= today) {
    const periodEnd = new Date(cursor);
    periodEnd.setDate(periodEnd.getDate() + step);

    while (index < days.length && days[index].day < periodEnd) cumulative += days[index++].count;

    points.push({ date: `${cursor.getDate()} ${MONTHS[cursor.getMonth()]}`, value: cumulative });
    cursor.setDate(cursor.getDate() + step);
  }

  return { points, granularity };
}

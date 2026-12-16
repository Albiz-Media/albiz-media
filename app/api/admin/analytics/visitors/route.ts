import { requireAdminSession } from "@/app/lib/auth-guards";
import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const guard = await requireAdminSession(request, { name: "visitor-stats", perMinute: 60 });
  if (guard.error) return guard.error;

  try {
    const now = new Date();
    const last30m = new Date(now.getTime() - 30 * 60 * 1000);
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last7d  = new Date(now.getTime() - 7  * 24 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // The database does the counting; only the last 24 hours come back as rows
    const since30d = { gte: last30d };
    const [live, total24h, total7d, total30d, places, deviceGroups, pageGroups, recentLogs] = await prisma.$transaction([
      prisma.visitorLog.count({ where: { createdAt: { gte: last30m } } }),
      prisma.visitorLog.count({ where: { createdAt: { gte: last24h } } }),
      prisma.visitorLog.count({ where: { createdAt: { gte: last7d } } }),
      prisma.visitorLog.count({ where: { createdAt: since30d } }),
      prisma.visitorLog.groupBy({
        by: ["countryCode", "country", "lat", "lon"],
        where: { createdAt: since30d },
        _count: { _all: true },
        _max: { createdAt: true },
        orderBy: { _max: { createdAt: "desc" } },
      }),
      prisma.visitorLog.groupBy({
        by: ["device"], where: { createdAt: since30d },
        _count: { _all: true }, _max: { createdAt: true }, orderBy: { _max: { createdAt: "desc" } },
      }),
      prisma.visitorLog.groupBy({
        by: ["page"], where: { createdAt: since30d },
        _count: { _all: true }, _max: { createdAt: true }, orderBy: { _max: { createdAt: "desc" } },
      }),
      prisma.visitorLog.findMany({
        where: { createdAt: { gte: last24h } },
        select: { country: true, city: true, lat: true, lon: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Country breakdown. Groups arrive newest first, so the first one seen for a
    // country supplies its name and position, and equal counts keep that order.
    const countryMap: Record<string, { country: string; countryCode: string; count: number; lat: number; lon: number }> = {};
    for (const group of places) {
      if (!group.country || !group.countryCode) continue;
      const key = group.countryCode;
      if (!countryMap[key]) {
        countryMap[key] = { country: group.country, countryCode: key, count: 0, lat: group.lat ?? 0, lon: group.lon ?? 0 };
      }
      countryMap[key].count += (group._count as { _all: number })._all;
    }
    const countries = Object.values(countryMap).sort((a, b) => b.count - a.count);

    /** Adds up groups, filing a blank value under its default label. */
    const tally = (groups: { value: string | null; count: number }[], blank: string) => {
      const totals: Record<string, number> = {};
      for (const g of groups) {
        const key = g.value ?? blank;
        totals[key] = (totals[key] ?? 0) + g.count;
      }
      return Object.entries(totals).sort((a, b) => b[1] - a[1]);
    };

    // Device breakdown
    const devices = tally(deviceGroups.map(g => ({ value: g.device, count: (g._count as { _all: number })._all })), "Desktop")
      .map(([device, count]) => ({ device, count }));

    // Page breakdown
    const pages = tally(pageGroups.map(g => ({ value: g.page, count: (g._count as { _all: number })._all })), "/")
      .map(([page, count]) => ({ page, count }))
      .slice(0, 10);

    // Hourly traffic for last 24h
    const hourly: Record<string, number> = {};
    for (let i = 23; i >= 0; i--) {
      const h = new Date(now.getTime() - i * 60 * 60 * 1000);
      hourly[`${h.getHours()}:00`] = 0;
    }
    for (const log of recentLogs) {
      const h = `${new Date(log.createdAt).getHours()}:00`;
      if (h in hourly) hourly[h]++;
    }
    const hourlyData = Object.entries(hourly).map(([hour, count]) => ({ hour, count }));

    // Aggregated country dots — very faint background context
    const globePoints = countries.slice(0, 50).map(c => ({
      lat: c.lat, lng: c.lon, size: Math.min(c.count * 0.15 + 0.2, 1.5),
      color: "rgba(244,68,68,0.2)", label: `${c.country}: ${c.count} total`,
    }));

    const last5m = new Date(now.getTime() - 5 * 60 * 1000);
    const liveLogs = recentLogs.filter(l => new Date(l.createdAt) >= last30m && l.lat && l.lon);

    // Group visitors by approximate location (1° grid ≈ 110km) so dots stay on land
    const locMap = new Map<string, { lat: number; lon: number; count: number; city: string; recency: "hot" | "warm" }>();
    for (const l of liveLogs) {
      // Round to 1 decimal to cluster nearby visits without spreading
      const key = `${l.lat!.toFixed(1)},${l.lon!.toFixed(1)}`;
      const rec = new Date(l.createdAt) >= last5m ? "hot" : "warm";
      if (locMap.has(key)) {
        const e = locMap.get(key)!;
        e.count++;
        if (rec === "hot") e.recency = "hot"; // hot wins
      } else {
        locMap.set(key, { lat: l.lat!, lon: l.lon!, count: 1, city: l.city ?? l.country ?? "Visitor", recency: rec });
      }
    }

    const liveRings = Array.from(locMap.values()).map(g => ({
      lat: g.lat,
      lng: g.lon,
      recency: g.recency,
      count: g.count,
      label: `${g.city} · ${g.count} visitor${g.count > 1 ? "s" : ""} · ${g.recency === "hot" ? "just now" : "5-30 min ago"}`,
    }));

    // Live arcs: draw from each visitor country toward the platform origin.
    // Platform origin (server/HQ) is read from env; falls back to a neutral central point.
    const originLat = parseFloat(process.env.PLATFORM_ORIGIN_LAT ?? "20");
    const originLng = parseFloat(process.env.PLATFORM_ORIGIN_LNG ?? "78");
    const liveArcs = countries.slice(0, 6).map(c => ({
      startLat: c.lat, startLng: c.lon,
      endLat: originLat, endLng: originLng,
      color: ["#F44444", "rgba(244,68,68,0)"],
    }));

    return NextResponse.json({
      live,
      total24h,
      total7d,
      total30d,
      countries: countries.slice(0, 20),
      devices,
      pages,
      hourlyData,
      globePoints,
      liveRings,
      liveArcs,
    });
  } catch (err: unknown) {
    console.error("[admin/analytics/visitors]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

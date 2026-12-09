-- Phase 5.1: measurement tables. Additive only.
CREATE TABLE IF NOT EXISTS "RecDailyMetric" (
  "date" DATE NOT NULL,
  "surface" TEXT NOT NULL,
  "variant" TEXT NOT NULL,
  "metric" TEXT NOT NULL,
  "numerator" DOUBLE PRECISION NOT NULL,
  "denominator" DOUBLE PRECISION NOT NULL DEFAULT 0,
  PRIMARY KEY ("date","surface","variant","metric")
);
CREATE INDEX IF NOT EXISTS "RecDailyMetric_metric_date_idx" ON "RecDailyMetric"("metric","date");
CREATE TABLE IF NOT EXISTS "UserActiveDay" (
  "userId" INTEGER NOT NULL,
  "day" DATE NOT NULL,
  PRIMARY KEY ("userId","day"),
  CONSTRAINT "UserActiveDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "UserActiveDay_day_idx" ON "UserActiveDay"("day");

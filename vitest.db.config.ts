import { defineConfig } from "vitest/config";
import path from "node:path";

// DB-backed integration tests (plan task 0.6). Run on demand:
//   docker compose -f docker-compose.test.yml up -d
//   DATABASE_URL=postgresql://test:test@localhost:5544/albiz_test DIRECT_URL=<same> npx prisma migrate deploy
//   DATABASE_URL=<same> npx vitest run -c vitest.db.config.ts
export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.db.test.ts"],
    exclude: ["node_modules/**", ".next/**"],
    fileParallelism: false,
    testTimeout: 20000,
  },
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  css: { postcss: { plugins: [] } },
});

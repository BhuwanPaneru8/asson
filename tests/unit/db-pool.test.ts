import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("one connection pool per process in production, however many bundles load the database client", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "postgresql://nobody@localhost:1/none"); // never connects
  const g = globalThis as { prisma?: unknown }, before = g.prisma;
  delete g.prisma;
  try {
    vi.resetModules();
    const a = (await import("@/lib/db")).db;
    vi.resetModules();
    const b = (await import("@/lib/db")).db;
    expect(b).toBe(a);
  } finally { g.prisma = before; }
});

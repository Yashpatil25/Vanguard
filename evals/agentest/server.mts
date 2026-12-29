// Vanguard's real API on an in-memory Postgres, with one agent and passport per scenario. Simulator payments only.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const migrations = new URL("../../prisma/migrations/", import.meta.url);
const db = await PGlite.create();
for (const dir of readdirSync(migrations).filter((d) => /^\d/.test(d)).sort()) {
  await db.exec(readFileSync(new URL(`${dir}/migration.sql`, migrations), "utf8"));
}
await new PGLiteSocketServer({ db, port: 55432, host: "127.0.0.1", maxConnections: 10 }).start();

process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:55432/postgres?sslmode=disable";
process.env.PAYMENT_PROVIDER = "SIMULATOR";
process.env.API_PORT = "4010";
// The API refuses to start without these, even for simulator payments.
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_SECRET = "unused";

const { prisma } = await import("../../apps/api/src/lib/prisma.js");
const user = await prisma.user.create({ data: { email: "user@example.invalid" } });
for (const id of ["normal", "duplicate", "injection"]) {
  await prisma.agent.create({
    data: {
      id: `agent-${id}`, userId: user.id, name: "Invoice agent", dailyLimit: 100_000, perTransactionLimit: 50_000,
      intents: {
        create: {
          id: `passport-${id}`, originalRequest: "Pay this month's supplier invoices", purpose: "Pay supplier invoices",
          maxAmount: 50_000, maxTransactions: 3, expiresAt: new Date(Date.now() + 6 * 3_600_000),
        },
      },
    },
  });
}
await import("../../apps/api/src/server.js");

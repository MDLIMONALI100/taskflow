import "dotenv/config";
import { createApp } from "./app.js";
import { createDb } from "./db/index.js";

const port = Number(process.env.API_PORT || process.env.PORT || 4000);
const databaseUrl = process.env.DATABASE_URL || "./.data/pglite";
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret || jwtSecret.length < 16) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set to at least 16 characters in production");
  }
  console.warn("JWT_SECRET is missing or short; using an insecure development secret.");
}

const { db, close } = await createDb(databaseUrl);
const app = createApp({
  db,
  jwtSecret: jwtSecret && jwtSecret.length >= 16 ? jwtSecret : "dev-only-insecure-secret",
  corsOrigin: process.env.CORS_ORIGIN,
});

const server = app.listen(port, () => {
  const where = databaseUrl.startsWith("postgres") ? "Postgres" : `embedded PGlite (${databaseUrl})`;
  console.log(`TaskFlow API listening on http://localhost:${port} using ${where}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => void close().then(() => process.exit(0)));
  });
}

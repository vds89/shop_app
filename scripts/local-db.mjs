// Starts a throw-away local PostgreSQL (real Postgres binaries) for development/tests, no Docker or account needed.
// Usage: npm run db:local   then use  DATABASE_URL=postgres://postgres:postgres@localhost:54329/shop
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";

const dir = ".local-pg";
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "postgres", port: 54329, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });
const fresh = !fs.existsSync(`${dir}/PG_VERSION`);
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("shop");
console.log("Local Postgres ready: postgres://postgres:postgres@localhost:54329/shop  (Ctrl+C to stop)");
const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);

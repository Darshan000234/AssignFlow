import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parse } from "dotenv";
import { randomBytes } from "node:crypto";
import pg from "pg";

const file = existsSync(".env.test") ? ".env.test" : "test.env.example";
const url = new URL(parse(readFileSync(file)).DATABASE_URL);
if (
  !["postgresql:", "postgres:"].includes(url.protocol) ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.username ||
  !url.port ||
  url.pathname !== "/assignflow_test" ||
  url.search ||
  url.hash
) {
  throw new Error(
    "Tests require a local PostgreSQL URL for assignflow_test with an explicit port.",
  );
}

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";
const client = new pg.Client({
  connectionString: adminUrl.href,
  connectionTimeoutMillis: 4000,
});
try {
  await client.connect();
  const result = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = 'assignflow_test'",
  );
  if (!result.rowCount) await client.query("CREATE DATABASE assignflow_test");
} finally {
  await client.end();
}

// Child processes inherit the test URL even if the shell already exports a development URL.
const env = {
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: url.href,
  JWT_SECRET: randomBytes(32).toString("hex"),
  APP_ORIGIN: "http://127.0.0.1:5173",
};
const run = (...args) =>
  execFileSync(process.execPath, args, { env, stdio: "inherit" });
run("node_modules/prisma/build/index.js", "migrate", "deploy");
run(
  "node_modules/vitest/vitest.mjs",
  "run",
  "--config",
  "vitest.database.config.js",
);

import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { TEST_DATABASE_URL } from "./database";

/** Rebuilds the test database from the migrations, as a new install would. Create it once: `createdb rankd_test`. */
export default async function setup() {
  if (!new URL(TEST_DATABASE_URL).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must name a database ending in _test: the tests erase it.");
  }
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error("Can't open the test database. Create it once with: createdb rankd_test", { cause });
  }
  await client.query("drop schema public cascade; create schema public;");
  await client.end();
  execFileSync(process.execPath, ["scripts/db-migrate.mjs"], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}

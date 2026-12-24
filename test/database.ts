/** The tests empty this database, so it must never be the live one: setup refuses any name not ending in _test. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/rankd_test";

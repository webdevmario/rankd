import { TEST_DATABASE_URL } from "./database";

process.env.DATABASE_URL = TEST_DATABASE_URL;
// Nothing listens here, so a test that forgets to fake Stacks can't reach the real one.
process.env.STACKS_URL = "http://localhost:9";

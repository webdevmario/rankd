import "server-only";
import { Pool, type PoolClient } from "pg";

declare global {
  // Reused across dev hot reloads so each reload doesn't open a new pool.
  var rankdPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Add it to .env.local.");
  if (!globalThis.rankdPool) {
    globalThis.rankdPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    // Without a listener, Postgres restarting while a connection is idle is an uncaught error.
    globalThis.rankdPool.on("error", (error) => console.error("Lost an idle database connection", error));
  }
  return globalThis.rankdPool;
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  // The pool only listens for dropped connections it holds itself. The query under way fails and says so.
  const onDropped = (error: Error) => console.error("Lost the database connection during a save", error);
  client.on("error", onDropped);
  let broken = false;
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    // With the connection gone the rollback fails too: keep the first error, and don't reuse the connection.
    await client.query("rollback").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    client.release(broken);
    if (!broken) client.off("error", onDropped);
  }
}

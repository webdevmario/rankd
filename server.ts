import next from "next";
import { tailnetServer } from "./lib/tailnet.ts";

// Starts the built app, like `next start`. Only the server itself can see who is connecting, and Next's routes
// can't, so the home network is turned away here.
const port = Number(process.env.PORT || 3010);
const app = next({ port });
await app.prepare();

const handle = app.getRequestHandler();
const server = tailnetServer((req, res) => void handle(req, res));
server.listen(port, () => console.log(`rankd on http://localhost:${port}`));
// Next catches errors nobody handles and keeps running, so a taken port has to stop it here for launchd to retry
server.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
// Finish the requests already here, and the work they left for after the answer, before stopping
const stop = (code: number) => server.close(() => void app.close().finally(() => process.exit(code)));
process.once("SIGTERM", () => stop(143));
process.once("SIGINT", () => stop(130));

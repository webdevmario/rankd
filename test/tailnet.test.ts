import { get } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { onTailnet, tailnetServer } from "@/lib/tailnet";

it("lets in this Mac and Tailscale devices, nothing else", () => {
  const yes = ["127.0.0.1", "::1", "::ffff:127.0.0.1", "100.64.0.1", "100.127.255.254", "::ffff:100.100.1.2"];
  const no = [
    "192.168.50.20",
    "::ffff:192.168.50.20",
    "10.0.0.5",
    "100.63.255.255",
    "100.128.0.1",
    "8.8.8.8",
  ];
  for (const address of [...yes, "fd7a:115c:a1e0::1"]) expect(onTailnet(address), address).toBe(true);
  for (const address of [...no, "fd7a:115c:a1e1::1", "fe80::1", "fe80::1%en0", "2001:db8::1", "", undefined])
    expect(onTailnet(address), address).toBe(false);
});

it("answers 403 to a home device, also when it claims to come from Tailscale", async () => {
  let from = "";
  const server = tailnetServer((_req, res) => res.end("in"));
  // Next adds one of these itself, and Node hands it upgrades without asking the check
  server.on("upgrade", (_req, socket) => socket.end("HTTP/1.1 200 OK\r\n\r\n"));
  server.on("connection", (socket) => Object.defineProperty(socket, "remoteAddress", { value: from }));
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));

  const status = (address: string, more = {}) => {
    from = address;
    const { port } = server.address() as AddressInfo;
    const headers = { "X-Forwarded-For": "100.100.1.2", Connection: "close", ...more };
    return new Promise((done, failed) => {
      get({ port, host: "127.0.0.1", headers, agent: false }, (res) => done(res.resume().statusCode)).on(
        "error",
        failed,
      );
    });
  };
  try {
    expect(await status("::ffff:192.168.50.20")).toBe(403);
    expect(await status("::ffff:192.168.50.20", { Connection: "Upgrade", Upgrade: "websocket" })).toBe(403);
    expect(await status("::ffff:100.100.1.2")).toBe(200);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

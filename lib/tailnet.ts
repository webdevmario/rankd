import { createServer, type RequestListener } from "node:http";
import { BlockList, isIPv6 } from "node:net";

const allowed = new BlockList();
allowed.addSubnet("127.0.0.0", 8, "ipv4");
allowed.addAddress("::1", "ipv6");
allowed.addSubnet("100.64.0.0", 10, "ipv4"); // Tailscale's addresses
allowed.addSubnet("fd7a:115c:a1e0::", 48, "ipv6");

/** Whether an address is this Mac itself or a device on the tailnet */
export function onTailnet(address: string | undefined): boolean {
  if (!address) return false;
  return allowed.check(address, isIPv6(address) ? "ipv6" : "ipv4");
}

/**
 * There is no sign-in, so who can connect is the only protection: anything on the home network gets a 403.
 * It looks at the connection itself, because X-Forwarded-For is whatever the sender says it is.
 * Requests to switch to a WebSocket would skip this check, so they're answered like any other request.
 */
export function tailnetServer(handle: RequestListener) {
  return createServer({ shouldUpgradeCallback: () => false }, (req, res) => {
    if (onTailnet(req.socket.remoteAddress)) return handle(req, res);
    res.writeHead(403, { "Content-Type": "text/plain" }).end("rankd only answers over Tailscale");
  });
}

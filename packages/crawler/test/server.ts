import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { GuardOptions } from "../src/guard";

export type Route = { status?: number; headers?: Record<string, string>; body?: string; delayMs?: number };
type Handler = Route | ((req: IncomingMessage, res: ServerResponse) => void);

/** A tiny HTTP server on 127.0.0.1 for crawler tests. */
export async function startServer(routes: Record<string, Handler>) {
  let rewrite = (body: string) => body;
  const server = createServer((req, res) => {
    const handler = routes[req.url ?? "/"];
    if (!handler) {
      res.writeHead(404, { "content-type": "text/html" });
      res.end("<!doctype html><title>Not found</title>");
      return;
    }
    if (typeof handler === "function") return handler(req, res);
    const send = () => {
      res.writeHead(handler.status ?? 200, { "content-type": "text/html; charset=utf-8", ...handler.headers });
      res.end(rewrite(handler.body ?? ""));
    };
    if (handler.delayMs) setTimeout(send, handler.delayMs);
    else send();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    origin: `http://localhost:${port}`,
    /** Transform every route body before sending (e.g. to insert the origin). */
    rewrite: (fn: (body: string) => string) => {
      rewrite = fn;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Guard options for a test server: loopback on its port, and "localhost" resolved to 127.0.0.1. */
export const loopback = (port: number): GuardOptions => ({
  allowLoopbackPorts: [port],
  resolve: async () => [{ address: "127.0.0.1", family: 4 }],
});

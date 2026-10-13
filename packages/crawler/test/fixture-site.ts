import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, relative } from "node:path";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

function routesFrom(dir: string): Map<string, string> {
  const routes = new Map<string, string>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const rel = `/${relative(dir, full).split("\\").join("/")}`;
      routes.set(rel === "/index.html" ? "/" : rel.endsWith(".html") ? rel.slice(0, -5) : rel, full);
    }
  };
  walk(dir);
  return routes;
}

/** Serves the fixture site: "/about" → about.html; "{{origin}}" → this server's origin. Unknown paths 404. */
export async function startFixtureSite(dir: string, port = 0, host?: string) {
  const routes = routesFrom(dir);
  const server = createServer((req, res) => {
    const file = routes.get((req.url ?? "/").split("?")[0]!);
    if (!file) {
      res.writeHead(404, { "content-type": TYPES[".html"] });
      res.end("<!doctype html><title>Not found</title><h1>Not found</h1>");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file, "utf8").replaceAll("{{origin}}", `http://${req.headers.host}`));
  });
  await new Promise<void>((resolve) => (host ? server.listen(port, host, resolve) : server.listen(port, resolve)));
  const actual = (server.address() as AddressInfo).port;
  return {
    port: actual,
    origin: `http://localhost:${actual}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

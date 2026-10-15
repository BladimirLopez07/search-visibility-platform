import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFetcher, FetchError } from "../src/fetch";
import { loopback, startServer } from "./server";

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer({
    "/": { body: "<!doctype html><title>Home</title>" },
    "/moved": { status: 301, headers: { location: "/" } },
    "/loop": { status: 302, headers: { location: "/loop" } },
    "/metadata": { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } },
    "/image": { headers: { "content-type": "image/png" }, body: "PNG" },
    "/robots.txt": { headers: { "content-type": "text/plain" }, body: "User-agent: *" },
    "/huge": { body: "x".repeat(5_000) },
    "/slow": { body: "late", delayMs: 500 },
  });
});
afterAll(() => server.close());

const fetcher = () => createFetcher({ ...loopback(server.port), userAgent: "SVPBot-test", maxBytes: 1_000, timeoutMs: 200 });

describe("createFetcher()", () => {
  it("fetches HTML and follows relative redirects, re-checking each hop", async () => {
    const f = fetcher();
    const res = await f.fetch(`${server.origin}/moved`);
    expect(res).toMatchObject({ status: 200, finalUrl: `${server.origin}/`, body: "<!doctype html><title>Home</title>" });
    await f.close();
  });

  it("stops redirect loops", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/loop`)).rejects.toMatchObject({ code: "too_many_redirects" });
    await f.close();
  });

  it("refuses a redirect to the cloud metadata address", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/metadata`)).rejects.toMatchObject({ code: "blocked" });
    await f.close();
  });

  it("skips non-HTML bodies unless text is asked for", async () => {
    const f = fetcher();
    expect((await f.fetch(`${server.origin}/image`)).body).toBeNull();
    expect((await f.fetch(`${server.origin}/robots.txt`, "text")).body).toBe("User-agent: *");
    await f.close();
  });

  it("caps response size and time", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/huge`)).rejects.toMatchObject({ code: "too_large" });
    await expect(f.fetch(`${server.origin}/slow`)).rejects.toMatchObject({ code: "timeout" });
    await f.close();
  });

  it("refuses hostnames that resolve to private addresses", async () => {
    const f = createFetcher({ userAgent: "SVPBot-test", resolve: async () => [{ address: "10.0.0.1", family: 4 }] });
    const err = await f.fetch("http://intranet.example/").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect(err).toMatchObject({ code: "blocked" });
    await f.close();
  });
});

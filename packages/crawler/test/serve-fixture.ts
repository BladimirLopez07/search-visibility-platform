import { fileURLToPath } from "node:url";
import { startFixtureSite } from "./fixture-site";

const port = Number(process.argv[2] ?? 4555);
const site = await startFixtureSite(fileURLToPath(new URL("./fixtures/site", import.meta.url)), port);
console.log(`Fixture site on ${site.origin}`);

import { createDb } from "../client";
import { seedPlans } from "../plans/service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const { db, close } = createDb(url);
await seedPlans(db);
await close();
console.log("Plans seeded.");

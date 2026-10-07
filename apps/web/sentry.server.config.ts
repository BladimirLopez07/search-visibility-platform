// Sentry for the Next.js server (sentry.server.config) / edge runtime (sentry.edge.config).
// Privacy settings are shared with the worker: see @svp/core SENTRY_DATA_COLLECTION.
import * as Sentry from "@sentry/nextjs";
import { SENTRY_DATA_COLLECTION } from "@svp/core/observability"; // runtime-neutral entry (no node:crypto)

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.APP_STAGE ?? "local",
  tracesSampleRate: 0.1,
  dataCollection: { ...SENTRY_DATA_COLLECTION, httpBodies: [...SENTRY_DATA_COLLECTION.httpBodies] },
});

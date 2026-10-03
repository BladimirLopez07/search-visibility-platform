/**
 * Sentry `dataCollection` for every runtime (web + worker). Sentry v11 collects user info,
 * headers, bodies, AI inputs/outputs, DB query values, job args, and stack-frame local
 * variables by default; any of those could carry tokens, decrypted keys, or customer content
 * (SECURITY.md: never send secrets or personal data to Sentry). Keep everything off.
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} as const;

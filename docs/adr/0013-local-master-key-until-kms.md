# ADR-0013: Local master key on the local stage; Cloud KMS for staging and production

- **Date:** 2026-10-06
- **Status:** Accepted (amends ADR-0007)

## Context
ADR-0007 chose Google Cloud KMS for every deployment stage, including local. Setting up the `svp-nonprod` billing account required a $30 prepayment that left the account inactive, blocking the KMS key. Nothing stores real secrets until sub-projects 3, 5, and 6 (plugin keys, AI keys, Search Console tokens).

## Options considered
1. **Wait for Google billing**: keeps ADR-0007 as is; blocks closing Foundation 1A.
2. **Local master key from an env var on the local stage only**: free, no account; same envelope code path; weaker key custody, acceptable because local holds no real secrets.
3. **Another KMS provider (AWS, Azure)**: same protection, another account and card.

## Decision
Option 2. `createKeyWrapperFromEnv()` uses Cloud KMS whenever `KMS_KEY_NAME` is set; otherwise it accepts `LOCAL_MASTER_KEY` (base64, 32 bytes) **only when `APP_STAGE=local`**, and throws on any other stage. Staging and production still require Cloud KMS (ADR-0007 unchanged for them).

## Why
The valuable part of ADR-0007 (envelope encryption, row-bound AAD, one swappable `KeyWrapper`) is built and tested; only the local key's custody changes, where there is nothing real to protect.

## Consequences
- Switching local to KMS later is configuration only: set `KMS_KEY_NAME` and credentials.
- Never copy a local master key to another stage; local ciphertexts are not portable.
- Revisit before the tester stage: create the KMS key for staging (SETUP.md §7b).

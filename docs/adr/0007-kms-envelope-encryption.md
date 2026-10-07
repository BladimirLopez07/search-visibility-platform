# ADR-0007: Google Cloud KMS envelope encryption for stored secrets

- **Date:** 2026-10-01
- **Status:** Accepted; amended by [ADR-0013](0013-local-master-key-until-kms.md) (local stage uses an env master key)

## Context
We store user AI keys, Google OAuth refresh tokens, and per-environment plugin secrets (REQUIREMENTS: Data). They must be encrypted with a key held outside the database. Owner chose KMS from day one.

## Options considered
1. **Google Cloud KMS**: master key never leaves Google, audited use, rotation and revocation; we already need a Google Cloud project (PageSpeed, Search Console OAuth).
2. **AWS KMS**: equivalent; adds an AWS account.
3. **App master key in env vars**: simplest; key can be copied, no audit trail.
4. **Supabase Vault**: convenient; decryption happens inside the DB, so a DB compromise exposes secrets.

## Decision
Google Cloud KMS with envelope encryption: each secret encrypted with a random data key (AES-256-GCM); the data key is wrapped by the environment's KMS key. One KMS key per deployment stage (local, staging, production). Google Cloud projects: `svp-nonprod` (local + staging keys) and `svp-prod` (production, under the company account).

## Why
Strongest separation for little cost and no new vendor.

## Consequences
The web app on Vercel authenticates to Google with workload identity federation (no stored key); Railway and local use a service-account key restricted to encrypt/decrypt on that one key. Decryption happens only where needed (worker for AI/Google/plugin calls). CI tests use a fake in-memory provider.

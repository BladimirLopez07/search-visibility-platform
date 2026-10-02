# ADR-0009: Plugin connection: redirect authorization with code fallback; HMAC-signed requests

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
The plugin is a remote-control channel into customer sites (SECURITY.md threat model). Connecting must be friendly; every later request must be authentic and non-replayable (REQUIREMENTS task 3).

## Options considered
1. **Redirect authorization (code + state + PKCE), code fallback**: one-click, familiar (Site Kit, Jetpack); more to build.
2. **Paste a one-time code only**: works everywhere; clunkier.
3. **WordPress Application Passwords**: no plugin needed; stores a full-privilege user credential and can't do most operations.

## Decision
Primary: redirect flow with `state` + PKCE, short-lived single-use authorization code exchanged by the plugin for a per-environment key pair. Fallback: one-time code (15 min) pasted into the plugin. All later requests both ways: HMAC-SHA256 over method, path, body hash, timestamp, nonce; 5-minute window; nonces stored to reject replays. Plugin accepts only a fixed, versioned operation set.

## Why
Best UX without weakening security; a compromised app still can't run arbitrary code on sites.

## Consequences
Key rotation and revocation on disconnect from either side. Operation set is versioned; the app never sends operations an older plugin doesn't support.

# ADR-0008: Entitlements and access codes now; Stripe at launch

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Testers should experience the real tier flow without paying; Stripe isn't needed until launch (REQUIREMENTS tasks 1, 13, 14).

## Options considered
1. **Own entitlements + access codes, Stripe later**: realistic flow now, no Stripe work yet; limit checks never depend on Stripe.
2. **Stripe test mode with test cards**: real checkout, but testers type fake cards and test subscriptions don't carry to live.
3. **Stripe live with 100%-off promotion codes**: most real; requires full Stripe integration now.

## Decision
Every limit and feature check reads the workspace's active **entitlement** (plan, source, dates). Sources: `code` and `manual` now; `stripe` and `trial` at launch. Platform admins create access codes (stored hashed) in the admin area.

## Why
Gives testers the full experience now and makes Stripe an add-on source later instead of a rewrite.

## Consequences
Launch task: Stripe Checkout, Customer Portal, verified webhooks, daily reconciliation, writing `stripe` entitlements. Codes remain for promos and partners. When an entitlement ends, the workspace falls back to Free.

# ADR-0004: Drizzle ORM with schema-defined RLS and generated migrations

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Database access must enforce workspace isolation with RLS as a second layer (SECURITY.md) and support reporting queries (score history, aggregates, jsonb).

## Options considered
1. **Drizzle**: TypeScript schema, RLS policies defined next to tables and emitted as migrations, documented Supabase RLS support, SQL-like queries.
2. **Prisma**: most popular, great docs and tooling; RLS policies must be maintained in separate raw-SQL migrations and user context set via a custom extension, which drifts.
3. **Supabase JS client only**: RLS-native; weaker typing for complex queries, no migrations of its own.

## Decision
Drizzle ORM. Migrations via `drizzle-kit generate` (reviewed SQL files committed to git) and `drizzle-kit migrate`. `drizzle-kit push` only for throwaway local experiments. Drizzle is the **only** source of schema changes (no Supabase CLI migrations, no dashboard edits).

## Why
RLS policies living in the same code as the tables is the deciding factor for a multi-tenant app.

## Consequences
Data layer exposes `asUser(session)` (runs queries in a transaction with the user's role and claims) and `forWorkspace(id)` for the worker. Fewer tutorials than Prisma.

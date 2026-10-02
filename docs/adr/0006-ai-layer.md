# ADR-0006: AI layer on Vercel AI SDK; model selection pending evaluation

- **Date:** 2026-10-01
- **Status:** Proposed

## Context
AI writes fix values and the Business Profile (REQUIREMENTS tasks 5, 6, 12). Must support a platform key and users' own keys for Anthropic, OpenAI, Google (and OpenRouter), validate output, and keep cost low.

## Options considered
1. **Vercel AI SDK**: one interface over providers (incl. OpenRouter), structured output validated by Zod, maintained.
2. **Own wrappers per provider SDK**: full control; we maintain four integrations.
3. **OpenRouter only**: one API to many models; users' direct provider keys wouldn't fit.

## Decision
Vercel AI SDK in `packages/ai`. **Models not yet chosen:** development uses free keys (OpenRouter free models or Google AI Studio). Before launch, compare candidate low-cost models (e.g. Gemini Flash-Lite, Claude Haiku, GPT mini-class) on a recorded set of sample pages for quality and cost; record the choice here and change status to Accepted.

## Why
Matches the "one AI layer, many providers" design with the least code.

## Consequences
Rules: compact page facts (never raw HTML), batching, content-hash cache, Zod-validated output, credits metered, tokens logged, no silent fallback from a user key to the platform key. Free tiers are never used in production (rate limits, no SLA, possible training on prompts).

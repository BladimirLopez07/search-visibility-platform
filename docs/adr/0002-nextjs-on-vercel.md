# ADR-0002: Next.js (App Router) on Vercel for the web app

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Stack is React. The marketing site and public scan page must be readable by search engines and AI crawlers (an SEO product must rank itself). The dashboard needs an API for the UI and the plugin.

## Options considered
1. **Next.js on Vercel**: React with server rendering, API routes, server actions; first-class hosting. Vercel lock-in for some features; function time limits.
2. **Vite React SPA + standalone Node API**: full control; no SSR for public pages (needs a separate static/Astro site), more plumbing.
3. **Next.js self-hosted (Railway/Fly)**: avoids Vercel; more ops work.

## Decision
Next.js App Router, TypeScript, deployed on Vercel (Hobby during non-commercial testing, Pro at launch).

## Why
SSR for SEO-critical public pages, one codebase for UI + API, fastest path for a solo developer.

## Consequences
All long-running work must go to the worker (ADR-0005), never Vercel functions. Middleware is never used for authorization. Revisit hosting if Vercel costs grow; Next.js can be self-hosted.

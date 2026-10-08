---
version: 1
slug: "apps-web-src-app-app-layout-tsx"
primary_target: "apps/web/src/app/app/layout.tsx"
related_targets: ["apps/web/src/app/(auth)/sign-in/page.tsx","apps/web/src/app/onboarding/page.tsx","apps/web/src/app/app/page.tsx","apps/web/src/app/app/plans/page.tsx","apps/web/src/app/app/settings/security/page.tsx","apps/web/src/app/admin/codes/page.tsx"]
---

# Foundation 1B surfaces: app shell, sign-in, onboarding, home (0 projects), plans, security, admin codes

- **Mode:** Operate (all surfaces). Sign-in and the signed-out landing are minimal entry points, not marketing.
- **Audience/job:** agency staff signing in for a long work session; owner setting up a workspace; platform admin issuing tester codes. Product truth: PRODUCT.md. Projects-home strategy: docs/design/briefs/projects-home.md.
- **Constraints:** keep every label, accessible name, test id, and behavior (e2e depends on them). WCAG 2.2 AA; axe clean. Code-led (no image generation).
- **Owner decisions (2026-10-07):** Public Sans + cobalt ink accent; left sidebar shell now.

## Direction contract

THESIS: Every screen is a page from an inspection report: ruled sheets, label/value rows, findings tagged by status. Refuses the default SaaS dashboard of shadowed rounded cards, gradient hero, and KPI tiles.

OWN-WORLD: Cool off-white ground, white sheets bounded by 1px rules (no shadows except the dialog), blue-black ink, one cobalt "inspector's ink" for actions and focus only. Pass/warn/fail appear only on tags and score bands. Public Sans with tabular numerals; JetBrains Mono only for access codes. Square-ish 4–6px corners; tables and definition lists drawn from hairline rules.

STORY: The visitor knows where they are (workspace, section), what state they are in (plan, MFA on/off, code status), and has one obvious next action per screen.

FIRST VIEWPORT: Signed in: a 232px left sidebar (workspace name at the top, nav as ruled rows, sign out at the foot) beside a ruled content sheet. Home: centered "Scan your site" headline, one URL field + Scan, a quiet "arrives next release" note, and the plan line as a report header row. Sign-in: a single narrow report sheet with a header rule, the form, and a fine-print footer.

FORM: The Inspection Report, calm finish (position 1, pinned by the owner's confirmed brief), seed key 6b74b7d7. Signature interaction: the 6-digit code slots fill like a form's boxed entry fields with a cobalt caret; the one-time access code is presented as a certificate line in the dialog. Motion grammar: 160–200ms exponential ease-out, opacity + 4px translate, honoring reduced motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

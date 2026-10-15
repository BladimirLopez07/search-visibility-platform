---
name: WP Dashboard
description: An inspection report for SEO, AEO, and GEO fixes pushed to WordPress. Ruled white sheets, one cobalt ink.
colors:
  ground: "oklch(0.972 0.003 250)"
  surface: "oklch(1 0 0)"
  sunken: "oklch(0.955 0.004 250)"
  ink: "oklch(0.235 0.02 255)"
  muted: "oklch(0.47 0.016 255)"
  rule: "oklch(0.9 0.006 255)"
  rule-strong: "oklch(0.8 0.01 255)"
  cobalt-ink: "oklch(0.48 0.17 264)"
  cobalt-ink-hover: "oklch(0.42 0.17 264)"
  cobalt-on-accent: "oklch(1 0 0)"
  cobalt-wash: "oklch(0.955 0.022 264)"
  pass: "oklch(0.47 0.11 152)"
  pass-wash: "oklch(0.96 0.03 152)"
  warn: "oklch(0.5 0.11 70)"
  warn-wash: "oklch(0.965 0.04 85)"
  fail: "oklch(0.52 0.19 27)"
  fail-wash: "oklch(0.96 0.025 27)"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    letterSpacing: "-0.01em"
  section:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  caption:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
  code:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 500
rounded:
  sm: "4px"
  md: "6px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "20px"
  lg: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-ink}"
    textColor: "{colors.cobalt-on-accent}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-ink-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-danger:
    backgroundColor: "{colors.fail}"
    textColor: "{colors.cobalt-on-accent}"
    rounded: "{rounded.md}"
    height: "40px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 12px"
  sheet:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "20px"
  status-tag-neutral:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    height: "24px"
  nav-item-active:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
---

# Design System: WP Dashboard

## Overview

**Creative North Star: "The Inspection Report, calm finish"**

Every screen is a page from an inspection report: white sheets on a cool off-white ground, bounded by 1px rules, with label/value rows and findings tagged by status. It is built for agency staff in long daytime work sessions, so it is light only, quiet, and dense enough to scan. One cobalt ink marks what you can act on; everything else is blue-black ink on paper.

Depth is drawn with rules, not shadow. Corners are square-ish (4 to 6px). Tables and definition lists are hairline-ruled. The system refuses the default SaaS dashboard: shadowed rounded cards, gradient heroes, KPI tiles.

**Key Characteristics:**
- Light only (`color-scheme: light`); no dark theme.
- Ruled sheets, no shadows except the modal dialog.
- Cobalt is ink for actions, links, and focus; status color lives only on tags and score bands.
- Public Sans throughout; JetBrains Mono only for codes and keys.
- Left sidebar shell (232px) from md up; top bar with horizontal nav below md.

## Colors

A cool, slightly blue-tinted neutral set (hue 250-255) plus one cobalt and three status hues.

### Primary
- **Cobalt Ink** (cobalt-ink, hover cobalt-ink-hover): primary buttons, text links (underlined), focus outline (2px, 2px offset), focused field border, OTP caret, text caret. Cobalt Wash (cobalt-wash) is the 3px focus halo on fields and the text selection tint.

### Neutral
- **Cool Paper** (ground): page background.
- **White Sheet** (surface): every sheet, field, toast, dialog.
- **Sunken Stock** (sunken): active nav row, hover fill, table header tint (60%), code chips, disabled fields, neutral tag.
- **Blue-Black Ink** (ink): text and secondary-button text.
- **Margin Grey** (muted): supporting text, inactive nav, table headers, hints. Meets AA on ground and surface.
- **Hairline** (rule): 1px dividers and sheet borders. **Strong Hairline** (rule-strong): field, secondary button, and neutral-tag borders.

### Status (tags and score bands only)
- **Pass** green, **Warn** amber, **Fail** red, each with a wash for the tag fill. Fail also colors inline error text and the invalid field border, and the danger button; that is the only use outside tags.
- The score band ramp is the only score color system: 0-49 Poor (fail), 50-79 Needs work (warn), 80-100 Good (pass). It is built as the Score Band component, and always shows the number plus the band word. "Emerging" findings use the neutral tag, not warn.

### Named Rules
**The Inspector's Ink Rule.** Cobalt appears only on actions, links, and focus. Never on decoration, icons, active nav, or identity tints. Active nav is a sunken fill with ink text.
**The Status Reservation Rule.** Pass, warn, and fail never appear outside tags and score bands. A check in a table is ink. "Your plan" is a neutral tag with a check mark.

## Typography

**Display / Body Font:** Public Sans (ui-sans-serif, system-ui fallback), via `--font-public-sans`
**Mono Font:** JetBrains Mono (ui-monospace fallback), via `--font-jetbrains-mono`

**Character:** A plain, sturdy grotesque set small and semibold for headings, the way a form is typeset. Mono appears only where a character-exact string is the content.

### Hierarchy
- **Display** (600, 3rem at md / 2.25rem below, -0.02em): signed-out landing h1 only.
- **Headline** (600, 1.875rem, -0.02em, balanced): "Scan your site" on home.
- **Title** (600, 1.5rem, -0.01em): page header h1 (PageHeader); entry sheet h1 is 1.25rem.
- **Section** (600, 15px): sheet header h2, plan names, wordmark.
- **Body** (400, 14px, muted for support): default text.
- **Label** (500, 13px): field labels, small buttons, table-adjacent labels.
- **Caption** (400/500, 12px): hints, footnotes, table headers (muted, medium, no uppercase), tags.
- **Code** (JetBrains Mono, 13px; 20px in OTP slots): access codes, six OTP slots, the TOTP secret.

### Named Rules
**The Mono Is Evidence Rule.** JetBrains Mono is for access codes, OTP slots, and the TOTP secret. Nothing else.
**The Honest Digits Rule.** Tabular numerals come only from `code` and the `.tabular-nums` class (globals.css). Tables are not automatic: mark numeric cells and score figures explicitly. Prose keeps proportional digits.

## Layout

Signed-in shell: a 232px left sidebar (surface, 1px right rule) beside a main column. The sidebar holds the wordmark, workspace context, nav rows, and a footer (sign out) pinned to the foot, sticky at full viewport height. Below md it becomes a top bar with horizontal scrolling nav, and the footer moves under the content. Content is max 1080px, centered, with 32px between sheets, padding 16px (mobile) / 40px (md+). Entry screens (sign-in, onboarding) are one 400px ruled sheet centered on the ground with a fine-print footnote below.

Rhythm: 6px nav and field gaps, 12px, 20px sheet padding (24px on entry sheets), 32px between sheets. Sheets divide into header row, body, and ruled sections; the home steps are a three-column ruled row (stacked below md). Tables live in a `relative overflow-x-auto` wrapper so absolute sr-only children cannot escape the clip. A skip link ("Skip to content", white chip with cobalt text) appears on focus at top-left and targets `#main`. Filterable lists show "Showing N of M" above the table. Tables stacked on one page share a `<colgroup>`, `table-fixed`, and the same min width so columns line up down the page; dates are `whitespace-nowrap tabular-nums` and never wrap.

## Elevation & Depth

Flat. Depth is a 1px rule on a white sheet over the tinted ground; sunken fills mark interaction. Toasts (Sonner) are ruled with `shadow-none`. The single exception is the modal dialog, which carries one soft shadow (`0 12px 40px -12px` of ink at 35%) over a 30% ink backdrop.

### Named Rules
**The No Shadow Rule.** No shadows except the modal dialog. Focus is an outline plus a cobalt-wash halo, not a glow.

## Shapes

Square-ish: 4px (`rounded-sm`) for tags and small markers, 6px (`rounded-md`) for buttons, fields, sheets, nav rows, OTP slots, and dialogs. Borders are 1px; the certificate code line is the one dashed border (strong hairline). No pills, no circles.

## Components

### Buttons
- **Shape:** 6px radius; heights 32 / 40 / 48px (sm / md / lg); medium weight.
- **Primary:** cobalt ink fill, white text; hover darkens to cobalt-ink-hover.
- **Secondary:** white, strong hairline border, ink text; hover sunken fill, border at 40% ink.
- **Danger:** fail fill, white text. **Ghost:** ink text, sunken on hover.
- **Disabled:** 55% opacity, not-allowed. Transition 150ms on color only.

### Inputs / Fields
- 40px tall, white, strong hairline, 6px radius, 14px text. Label above (13px medium), hint and error below at 12px.
- **Focus:** border turns cobalt, 3px cobalt-wash halo. **Error:** fail border and fail message. **Disabled:** sunken fill, muted text.
- Access code fields use mono, uppercase.
- **Forms keep what was typed after an error.** React resets uncontrolled forms after a server action, so the action echoes the submitted values in its state and fields take them as a keyed `defaultValue` (invite form, admin user lookup).

### OTP Code Input
Six boxed slots (44px by 52px) in mono 20px, a gap after the third. Active slot has cobalt border, halo, and a blinking cobalt caret.

### Sheet
White, 1px rule, 6px radius. Optional header row (min 48px, 15px semibold h2, rule beneath) and 20px body. PageHeader is a title with a bottom rule. A result shown inside a sheet (a looked-up account and its action) is a ruled section running edge to edge with a 1px top rule, never a bordered card nested in the sheet.

### Status Tag
24px tall, 4px radius, 1px border at 25% of the hue, wash fill, 12px medium text. Always an icon plus a word. Tones: pass, warn, fail, neutral (sunken, muted, strong hairline). An optional mark swaps the icon: check for identity ("Your plan"), clock for time or info tags; both are used on neutral tags, not to borrow status color.

### Score Band
A label (13px medium muted), the score (24px, 30px from sm, semibold, tabular), and a tag-shaped band word: Poor (fail), Needs work (warn), Good (pass), cut at 50 and 80. Optional 12px muted detail line. Color is never the only signal.

### Example Report
Sample content before real data exists. A sheet with a dashed strong-hairline border (the dashed border signals sample/example content), a header with a neutral "Example" tag and the sample domain, a three-up row of Score Bands, then findings rows: status tag + area (12px medium muted) on the left, title (14px medium) and a "Fix:" line (muted) on the right, separated by hairlines.

### Score Row
In the public scan report, three Score Bands sit in one sheet in a grid of three at every width, including phones, because the scores are read together (the Score Band itself stacks number and band word below sm). Columns are separated by 1px rules, with horizontal padding between them but none on the outer ends (first column no left padding, last no right). A ruled caption (1px top rule, 12px muted) closes the sheet: "Readiness measures what this site controls. It isn't a ranking or a prediction of AI citations."

### Issue Row
The findings list in the scan report: native `<details>`/`<summary>` rows in an ordered list, running edge to edge inside a sheet and separated by hairlines. The summary holds a severity Status Tag (Critical = fail, Warning = warn, Notice = neutral, plus a neutral clock "Emerging" tag for emerging checks), the title (14px medium), and a 12px muted tabular meta line: area, points, then page count or "Whole site". Points are whole numbers ("up to +N points", "less than 1 point" under 0.5); blocker issues read "Affects all three scores" instead. A chevron on the right rotates 90 degrees when open (150ms, no transition under reduced motion). Hover fills sunken at 60%; focus is a cobalt outline drawn inset. The open body has "Why it matters:" (muted), "How to fix:" (ink), "Example:" (12px muted), and an "Affected page(s)" list of short paths (pathname only when on the scanned origin), up to 5 then "and N more". A sign-in teaser may be the last ruled section of the same sheet, never a separate card.

### Failure State
A failed scan page is a PageHeader with the plain-language reason and a secondary "Try again" button; no red banner. When a firewall blocked the crawler, it adds an underlined cobalt link, "How to allow our crawler", to `/bot#allow`.

### Filter Tabs
Links in a ruled row, not buttons: `aria-current="page"` on the active one, 2px ink underline on active (medium ink), inactive muted with ink on hover, 36px tall, with a muted tabular count after each label. Underline is ink, never cobalt.

### Confirm Dialog (irreversible actions)
Base UI AlertDialog. The trigger is a secondary small button whose accessible name includes the object ("Revoke SVP-..."). The popup (up to 28rem) is titled with the action and names the object (code in mono), explains the consequence in muted text, then a ruled footer with a secondary Cancel and a danger confirm that shows a pending label. Same backdrop and shadow as the Dialog; success is confirmed with a toast. Shared component: `components/ui/confirm-action.tsx` (ConfirmAction).

### Secret Key and Code Entry
The TOTP secret shows in mono in 4-character groups with a secondary small "Copy key" button (icon is text-colored). A visible, aria-hidden "Authenticator code" label (13px medium) sits above the OTP slots, which carry the accessible name.

### Navigation
36px rows, 6px radius, 16px icons (1.75 stroke, same color as text). Inactive is muted; hover sunken and ink; active is sunken, medium, ink, with `aria-current="page"`.

### Dialog and Toast
Dialog: centered, up to 30rem, enters with opacity and a 6px rise over 200ms on `--ease-out-expo`. The one-time access code and invite links are a certificate line (shared component: `components/ui/one-time-secret-dialog.tsx`, OneTimeSecretDialog): mono, centered, dashed strong hairline on sunken. Toasts: white, ruled, bottom-right. Reduced motion collapses all durations.

## Do's and Don'ts

### Do:
- **Do** use cobalt only for actions, links (underlined), and focus.
- **Do** draw structure with 1px rules (rule, rule-strong) and white sheets on the ground.
- **Do** pair every status with an icon and a word.
- **Do** keep active nav as sunken fill and ink text.
- **Do** wrap tables in `relative overflow-x-auto` and mark numeric cells `tabular-nums`.
- **Do** confirm irreversible actions in a named AlertDialog with Cancel and a danger confirm.
- **Do** render scores with the Score Band (Poor under 50, Needs work 50-79, Good 80+), number plus word.
- **Do** mark sample content with a dashed strong-hairline border and a neutral "Example" tag.
- **Do** state plan and seat limits next to the action before the user tries (a 12px muted hint under the invite form: seats left, or what is still possible when full), not only as an error afterwards.
- **Do** rely on `cn()` (tailwind-merge) so later classes win.

### Don't:
- **Don't** put cobalt on decoration, icons, active nav, or identity tints.
- **Don't** use pass, warn, or fail outside tags, score bands, and error text.
- **Don't** add shadows except to the modal dialog; toasts stay `shadow-none`.
- **Don't** set tabular numerals on prose or assume tables get them automatically.
- **Don't** use warn for "Emerging" or other non-score states; use the neutral tag.
- **Don't** use mono outside codes and keys.
- **Don't** add a dark theme.
- **Don't** reach for shadowed rounded cards, gradient heroes, or KPI tiles.

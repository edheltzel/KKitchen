# Usability and accessibility audit: Kris's Kitchen

Date: 2026-12-08. Auditor: Crumble. Human version: [2026-12-08-usability-audit.human.md](2026-12-08-usability-audit.human.md).

## Scope and method

- App: the dev server on http://localhost:4321 (Astro dev, local data). The Home page was audited after Picasso's daisyUI rework landed (about 00:10 on 2026-12-09); Recipe, Cook, New, Edit, Week and Favorites were audited before their rework passes.
- Viewports: phone 390x844 (touch emulation, mobile) and 390x664 (iPhone Safari with its bars); desktop 1280x800 (mouse and keyboard). Light and dark.
- Tools: headless Chrome over CDP with the driver in [2026-12-08-usability-audit/probe.mjs](2026-12-08-usability-audit/probe.mjs); axe-core 4.14.1 (WCAG 2.0/2.1/2.2 A and AA plus best practice); forced :hover, :active and :focus-visible through CDP, compared as computed styles; real Tab, Enter, Escape and arrow keys; real touch taps, drags and swipes; navigator.vibrate stubbed to count haptic calls; prefers-reduced-motion emulated.
- Screenshots: [2026-12-08-usability-audit/shots/](2026-12-08-usability-audit/shots/), named `<page>-<width>-<theme>.png`.
- Fact checked on the web (2026-12-08): iOS Safari, and every iOS browser, has no `navigator.vibrate`. The only web haptic on iPhone is the system tick when a real tap toggles `<input type="checkbox" switch>` (iOS 18+); since iOS 26.5 it needs a trusted tap, so a scripted `label.click()` no longer ticks.

## What already works

- axe: 0 violations on Home, Recipe, New, Edit and Week in light and dark at both widths. Text contrast passes everywhere.
- Every focusable control shows a visible focus ring (2px primary, or Chrome's own ring that adapts to dark). Home search and the dock Add draw it on the wrapper and the circle.
- Dialogs: Plan sheet, Filters and the Week dinner picker move focus inside on open, close with Escape, and return focus to the button that opened them.
- Targets are 44px or more everywhere except the Week "Earlier" link.
- daisyUI modal motion (sheet slide) is off under reduced motion.
- Cook mode moves focus to the step heading on every step, so a screen reader reads the new step.
- The new Plan day sheet rows (Home rework) have hover, pressed and focus states; Ed's first finding is fixed in the working tree.
- Picking a day in the Plan sheet calls `navigator.vibrate(10)` (src/scripts/plan-ui.ts:133), on Android only.

## Findings

Severity: P0 blocks a task, P1 wrong in normal use or fails WCAG AA, P2 real gap with a workaround, P3 polish.
Owner: **Picasso** = visual design (src/styles/global.css, src/components). **Behaviour** = page scripts (src/scripts, component `<script>` blocks); fix when Ed assigns it.
E2E: the check that fails today and must pass after the fix.

### Haptics (Ed focus 3)

**K2 (P1) iPhone gets no haptics at all.** Ed and Kristina use iPhones. `navigator.vibrate` does not exist in iOS Safari, so the one haptic in the app (Plan day pick) never fires there. Expected: a tick on key actions on iPhone too. Options for Ed: (a) a shared `haptic()` helper that calls `navigator.vibrate` on Android and, on iPhone, puts a transparent `<label>` for a hidden `<input type="checkbox" switch>` over the key buttons so the real tap ticks; (b) Android only, and accept silence on iPhone. Needs Ed's decision. Owner: Behaviour plus Picasso for the overlay.

**K1 (P1) Haptics are missing on almost every key action.** Stubbed `navigator.vibrate` counted 0 calls for: rate (Home, Recipe), Undo, add a dinner on Week, remove a dinner on Week (button or swipe), cook Next step, drag reorder in the editor. Only the Plan day pick vibrates. Steps: 390px, tap Loved it on a card. Expected one short tick (10 ms). Owner: Behaviour. E2E: `e2e/a11y-undo.e2e.mjs` (rate, Undo), `e2e/a11y-pages.e2e.mjs` (Week add, Week remove).

### Accessibility (Ed focus 1)

**U1 (P1) Undo drops keyboard focus to the page body.** Home, 1280, keyboard: focus a card's Plan, Enter, pick a day with Enter, focus Undo, Enter. Focus lands on `<body>`; the next Tab starts from the top of the page. Same after Undo on phone. Expected: focus returns to the control the action came from (the card's Plan, the rating button, the Week day). Owner: Behaviour (src/scripts/undo-mount.ts, undo-slot.ts). E2E: `a11y-undo` U1.

**U2 (P1) The Undo bar disappears after 10 s even while it has focus, and keyboard users cannot reach it in time.** src/scripts/undo-bar.ts sets a fixed 10 s timer with no pause. The bar sits at the end of the DOM: after planning from the first card, 4 Tabs land in the second card, not on Undo; with 20+ cards it is unreachable before it expires. Fails WCAG 2.2.1 Timing Adjustable. Expected: the timer pauses while the bar is hovered or focused, and there is a quick way to reach it (move focus to Undo is too pushy; a skip key such as Ctrl+Z or F6 to the bar is enough). No visible countdown either. Owner: Behaviour; countdown look Picasso. E2E: `a11y-undo` U2.

**U3 (P2) The Undo message is announced unreliably.** The bar is `role="status"` and is shown by removing `hidden` in the same moment its text is set. A live region that is not in the accessibility tree before its text changes is often not read (VoiceOver on iOS in particular). After Undo nothing says it worked. Expected: a live region that is always rendered (visually hidden when idle) receives "Tomato Soup planned for Tuesday", then "Undone". Owner: Behaviour. E2E: `a11y-undo` U3.

**W1 (P1) Week: focus is lost after adding or removing a dinner.** Week, keyboard: focus "+ Add a dinner" for Tuesday, Enter, pick a recipe with Enter. The sheet closes and focus is `<body>` because the opener button is replaced by the dinner card. Same after Remove. Expected: focus on the new dinner (Change button) after add; on the day's "+ Add a dinner" after remove. Owner: Behaviour (src/scripts/week-page.ts). E2E: `a11y-pages` W1 (two checks).

**F1 (P1) Favorites list switch is an invalid tablist.** `#lists` has `role="tablist"` but its children are plain buttons with `aria-pressed` (axe: aria-required-children, critical, every theme and width). Arrow keys do nothing. Expected: daisyUI `tabs tabs-box` with `role="tab"` and `aria-selected` plus arrow keys, or drop `role="tablist"` and keep a toggle group. Picasso's plan already names `tabs tabs-box` for the Favorites pass. Owner: Picasso (src/pages/favorites.astro) plus Behaviour for arrow keys. E2E: `a11y-pages` F1.

**C1 (P2) Cook mode has no h1.** Page title is "Cooking Fried Chicken"; headings start at h2 "Gather" (axe page-has-heading-one). Expected: the recipe name as the h1 (it can be small). Owner: Picasso (CookView.astro). E2E: `a11y-pages` C1.

**E1 (P2) Editor drag handles are keyboard dead stops.** Each step and ingredient row has a "Drag to reorder" button in the Tab order that does nothing with Enter, Space or arrows. Move up and Move down already exist, so keyboard users pass three stops per row for nothing. Expected: take the handle out of the Tab order (`tabindex="-1"`), or make Space pick up and arrows move. Owner: Behaviour (RecipeEditRows.astro script). E2E: `a11y-real` E1.

**E2 (P2) Reordering is not announced.** Move step down works and keeps focus on the button, but nothing tells a screen reader the new position. Expected: a polite live region says "Step 2 moved to position 3". Owner: Behaviour. E2E: `a11y-real` E2.

**T1 (P2) Week "Earlier" link is 37x20 px.** Below the project's 44px rule and close to the WCAG 2.5.8 minimum of 24px. Expected: 44px tall target (daisyUI `btn btn-ghost btn-sm` with min-height 44). Owner: Picasso (week.astro). E2E: `a11y-pages` T1.

### Desktop hover states (Ed focus 2)

**H1 (P1) Most controls have no hover state at 1280.** Forced :hover changed no visible style on:
- Home (after rework): rating buttons (soft join: only a transparent shadow changes), I'm Ed / I'm Kristina, the dock links (Recipes, Week, Add, Favorites, Tonight), the card itself (the whole card is a link, no lift or title underline).
- Home: Plan (outline) changes only its border a shade, which reads as no change.
- Recipe: back link "Recipes", every ingredient tick row, Reset checks.
- Cook: Exit cooking mode, every ingredient row.
- Week: "+ Add a dinner", "Change the dinner", Remove, Earlier.
- Favorites: Family / Ed loved / Kristina loved.
- Editor: Move up, Move down, back link.
Filters, Undo, Cancel and the new Plan sheet rows do have hover. Expected: daisyUI's own hover on every `btn` (soft fills, outline fills, ghost tints), `menu` hover for rows, `dock` item hover, and a card hover (shadow or title underline). Owner: Picasso. E2E: `e2e/a11y-states.e2e.mjs` H1 (one check per page).

### Touch press states (Ed focus 3)

**P1 (P1) Most controls show no pressed state under the finger at 390.** Forced :active changed nothing, or only a 0.5px nudge, on: rating buttons, I'm Ed / I'm Kristina, dock links, Recipe back link and ingredient rows, Cook Exit and ingredient rows, Week add / change / remove, Week dinner picker rows, Favorites list switch. `.kk-rate-btn` also sets `-webkit-tap-highlight-color: transparent`, which removes iOS's own grey flash. Expected: a visible press (background tint plus a small scale such as 0.97, 100 to 150 ms) on every tappable control. Owner: Picasso. E2E: `a11y-states` P1 (one check per page).

### Micro-animations and reduced motion (Ed focus 4)

**M1 (P2) The Undo bar pops in and out with no motion.** It toggles `hidden`; computed transition and animation are 0 s. Expected: a 150 to 250 ms ease-out slide or fade in and out, none under reduced motion. Owner: Picasso (UndoBar.astro, global.css) with Behaviour (hide after the exit transition). E2E: `a11y-undo` M1 (and a guard that reduced motion stays still).

**M2 (P3) Reduced motion leaves two scale transitions on.** Under `prefers-reduced-motion: reduce` the new Plan sheet rows (`btn-ghost`, 0.15 s scale) and the dock Add circle (0.15 s transform) still animate. Expected: scale and transform transitions off under reduce (colour fades may stay). Owner: Picasso.

**M3 (P3) Drag reorder has no lift or settle.** The dragged row only drops to 60% opacity and other rows jump instantly. Expected: a small lift (shadow, scale 1.02) and a 150 ms settle of the other rows, none under reduce. Owner: Picasso.

**M4 (P3) Plan status flash runs 1.2 s.** `kk-plan-flash` is longer than the 150 to 250 ms guide; fine as a fade, but consider 600 ms. Owner: Picasso.

### Flow gaps

**C2 (P1) Cook mode: Next step is below the fold on long steps.** Fried Chicken at 390x664 (Safari with bars): Next sits at 911px on step 1, 1079px on step 2 and 831px on step 5, so a cook with floury hands must scroll to advance. Even at 390x844 it is off screen on steps 1 and 2. Tap zones exist but are invisible. Expected: Back and Next pinned at the bottom of the step screen (sticky, safe-area aware); the "use now" list scrolls instead. Owner: Picasso (CookView.astro). E2E: `a11y-real` C2.

**W2 (P2) Week: adding a dinner has no Undo, and the announcement is vague.** Planning from a card offers Undo; adding the same dinner from Week does not. The live text is "Planned a recipe on Monday." without the recipe name. Removing says "Took Fried Chicken off Mon" (short day name, while Plan says "Tuesday"). Expected: one pattern: "Fried Chicken planned for Monday" with Undo, "Fried Chicken taken off Monday" with Undo. Owner: Behaviour (copy and undo), needs Ed's nod.

**E3 (P2) Delete uses the browser's confirm and cannot be undone.** Edit page: Delete opens a native `confirm("Delete Fried Chicken? This cannot be undone.")`. Every other destructive action in the app uses the Undo bar. The red ghost Delete sits 24px under Cancel. Expected: a daisyUI `modal` confirm with a clear red Delete and Cancel, or delete with Undo; haptic on delete. Owner: Picasso (dialog) plus Behaviour; Ed decides which.

**E4 (P3) Save gives no progress feedback.** Save recipe guards double submits but the button does not change while saving. Expected: `btn` with `loading` spinner and disabled while the request runs, haptic on success. Owner: Picasso plus Behaviour.

## E2E checks added

All use e2e/harness.mjs and fail today. They are not in `npm run e2e` yet, so the chain stays green; add each file to the chain when its fixes land.

| File | Checks | Today |
|---|---|---|
| e2e/a11y-undo.e2e.mjs | U1, U2, U3, K1 rate, K1 Undo, M1, M1 reduced-motion guard | 1/7 pass (the guard) |
| e2e/a11y-states.e2e.mjs | H1 and P1 on Home, Recipe, Cook, Week, Favorites | 0/10 pass |
| e2e/a11y-pages.e2e.mjs | F1, C1, T1, W1 add, W1 remove, K1 Week add, K1 Week remove | 0/7 pass |
| e2e/a11y-real.e2e.mjs | C2 (real Fried Chicken), E1, E2 (editor on a local Worker) | 0/3 pass |

Run: `npm run build:fixture` then `node e2e/a11y-undo.e2e.mjs`, `node e2e/a11y-states.e2e.mjs`, `node e2e/a11y-pages.e2e.mjs`. `node e2e/a11y-real.e2e.mjs` builds the real site itself (`KK_REAL_DIST=<folder>` reuses a build). The runs above used the fixture build in dist/ from 18:53, which is the pre-rework UI; rerun after `npm run build:fixture` for Picasso's new Home.

Not covered by e2e: K2 (no iPhone in the loop; needs a real device, see docs/real-iphone-checklist.md), M2 to M4, W2, E3, E4 (design or product decisions first).

## todo.txt

- (B) Haptics on iPhone: pick switch-overlay or Android-only (K2) +kriskitchen @waiting Ed decision
- (B) Add haptics to rate, Undo, Week add/remove, save, delete (K1) +kriskitchen
- (B) Undo bar: keep focus, pause timer on focus/hover, always-on live region, enter/exit motion (U1 U2 U3 M1) +kriskitchen
- (B) Week: focus after add/remove, Undo on add, recipe name in messages (W1 W2) +kriskitchen
- (B) Hover and pressed states on every control (H1 P1) +kriskitchen (Picasso)
- (B) Cook: pin Back/Next on screen, add h1 (C2 C1) +kriskitchen (Picasso)
- (C) Favorites tabs, Earlier target, editor drag handle and reorder announcement, delete confirm, save loading (F1 T1 E1 E2 E3 E4) +kriskitchen

# Usability audit, one screen

Kris's Kitchen, 2026-12-08. Phone 390px touch and desktop 1280px mouse and keyboard, light and dark. Full report: [2026-12-08-usability-audit.md](2026-12-08-usability-audit.md).

| # | Sev | Where | Problem | Owner | E2E |
|---|---|---|---|---|---|
| K2 | P1 | iPhone, everywhere | No haptics at all: iPhone has no `navigator.vibrate` | Ed decides | none (real device) |
| K1 | P1 | Rate, Undo, Week, Cook, editor | Only Plan day pick vibrates; nothing else does | Behaviour | a11y-undo, a11y-pages |
| H1 | P1 | Every page, 1280 | Ratings, I'm Ed, dock, cards, back links, ingredient rows, Week buttons, Favorites switch: no hover | Picasso | a11y-states |
| P1 | P1 | Every page, 390 | Same controls: no pressed state under the finger | Picasso | a11y-states |
| U1 | P1 | Undo bar | Undo drops keyboard focus to the page body | Behaviour | a11y-undo |
| U2 | P1 | Undo bar | Vanishes after 10 s even while focused; keyboard can't reach it in time | Behaviour | a11y-undo |
| W1 | P1 | Week | Focus lost after adding or removing a dinner | Behaviour | a11y-pages |
| F1 | P1 | Favorites | Tab switch is an invalid tablist (axe critical), no arrow keys | Picasso | a11y-pages |
| C2 | P1 | Cook, phone | Next step below the fold on long steps (911px on a 664px screen) | Picasso | a11y-real |
| U3 | P2 | Undo bar | Message may not be read aloud; nothing says "Undone" | Behaviour | a11y-undo |
| M1 | P2 | Undo bar | Pops in and out with no motion | Picasso | a11y-undo |
| E1 | P2 | Editor | Drag handles are Tab stops that do nothing on keyboard | Behaviour | a11y-real |
| E2 | P2 | Editor | Reordering a step is not announced | Behaviour | a11y-real |
| T1 | P2 | Week | "Earlier" link is 37x20 px | Picasso | a11y-pages |
| C1 | P2 | Cook | No h1 | Picasso | a11y-pages |
| W2 | P2 | Week | Adding a dinner has no Undo; message has no recipe name | Ed decides | none |
| E3 | P2 | Editor | Delete is a browser confirm with no Undo | Ed decides | none |
| M2 | P3 | Home | Reduced motion still scales sheet rows and dock Add | Picasso | none |
| M3 | P3 | Editor | Drag has no lift or settle animation | Picasso | none |
| M4 | P3 | Home | Plan flash lasts 1.2 s | Picasso | none |
| E4 | P3 | Editor | Save shows no spinner while saving | Picasso | none |

**Works already:** axe finds 0 violations on 5 of 6 pages in both themes; contrast passes; focus rings visible; sheets trap focus, close on Escape and give focus back; 44px targets except Earlier; sheet motion off under reduced motion; new Plan sheet rows have hover and press.

**Needs Ed:**
1. iPhone haptics: switch-overlay trick (one tick per real tap, iOS 18+) or Android only?
2. Week add: offer Undo like Plan does?
3. Delete: in-app confirm dialog, or delete with Undo?

**E2E files** (fail today, not in `npm run e2e` yet): e2e/a11y-undo, a11y-states, a11y-pages, a11y-real.

## todo.txt
- Haptics decision (K2), haptics on key actions (K1)
- Undo bar fixes (U1 U2 U3 M1), Week focus and Undo (W1 W2)
- Hover and press states (H1 P1), Cook Next and h1 (C2 C1)
- Favorites tabs, Earlier, editor handles and announcements, delete, save (F1 T1 E1 E2 E3 E4)

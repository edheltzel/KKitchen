# Cooking mode notes

Route: `/cook/<recipe id>/`. Three screens in one page: Gather, Step n of N, Done.

- **Position**: the address ends in `#step-N` for a step or `#done` for Done. Returning to the recipe in the same tab offers Resume and Start over.
- **On `hashchange`**, browser Back or forward that changes the hash re-renders that screen, without clearing ticks.
- **Steps use replaceState, not pushState**, so Back leaves cooking mode in one tap instead of walking back through every step. Exit is the same: it goes back to the recipe page when you came from it, otherwise it follows the link. Neither asks to confirm.
- **Ticks are the recipe page's ticks** (see ticks-store-notes.md). Use now shows ingredients for the current step at the selected serving size.
- **Done clears that recipe's ticks**, which is what "Ingredient checks are cleared for next time" says, and offers Undo in the shared bar. Loading the page straight at `#done` (a reload) does not clear again.
- **Tap zones** on a step: the left 35% of the reading column goes back, the rest goes forward. Buttons, links, inputs, labels and any tap while text is selected keep their own behavior. Space beside the column on a desktop does nothing.
- **Wake lock**: the solid sun icon means “Screen stays on.” A dashed icon means “Screen may sleep.” Dismiss the notice with Got it. Exit and Done release the lock.
- **Timers**: choose a duration on a timed step. Timers keep counting across steps and reloads in the same tab. Keep Cook visible for alerts.
- **Finish** opens Done and shows labeled rating buttons and the Ed / Kristina picker.

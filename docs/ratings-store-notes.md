# Ratings store notes

Ratings are shared between phones. Changing Rating as lasts for this tab’s session and never changes the author of a recipe or whose notes and checks appear.

- **Recipe ids.** Ratings are keyed by a fixed `id` field on each recipe (today `example-1`, `example-2`, and so on), not the title. Renaming a recipe must keep its id, so its ratings and Family favorite stay attached. `tests/11-recipe-ids.test.mjs` guards this.
- **Time.** The real store stamps the time on the server and ignores the phone clock. The stand-in stamps `at` from the phone, which is fine for one phone only. A phone with a wrong clock must not be able to win an edit.
- **Favorites.** Family favorites require both people to love a recipe. Ed loved and Kristina loved use only the named rating. Want to try is shared and never changes anyone’s rating. The active tab is remembered for this session.

- A rating tap with nobody picked opens the Ed / Kristina row in place (on the recipe page, right under the buttons; on the Recipes grid, the picker at the bottom). The tapped rating is not applied or saved: the person taps again once picked. Applying it would toggle off a rating that person had already set the same way.

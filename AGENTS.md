## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Interface

Keep decorative textures behind the content, off photos and controls, and out of forced-colors mode. Put interaction motion in the `prefers-reduced-motion: no-preference` block in `src/styles/global.css`. Check both themes and the 102,400-byte CSS limit with `npm test`.

Use the shared `recipeGridClass` for Recipes and Favorites. Keep the rating and Plan buttons aligned across each row, with 44px targets even on narrow phones. Literata is bundled locally for headings, not controls.

Allow for a scrollbar when sizing the recipe grid. Keep wrapped Undo text above the raised Add button at 320px.

On mobile, keep the last recipe control above the dock when the browser toolbar returns. Reload at the end of the page and shrink the viewport by 90px without scrolling again. Check both recipes with an original link and recipes ending at the person picker in `e2e/recipe.e2e.mjs`.

Keep recipe links in the existing `source` field. Save link publishes directly to Recipes without a name, ingredients or steps. Keep the original URL even if preview metadata is unavailable. Never replace a user-uploaded photo with a preview. An omitted field preserves the link; an empty field clears it on a written recipe. A published card must retain either a link or a written recipe.

Only new recipes take `addedBy` from `locals.person`. Keep it unchanged through edits and draft publication. Show known creators only above Ratings on the recipe detail.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

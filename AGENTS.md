## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Interface

Keep decorative textures behind the content, off photos and controls, and out of forced-colors mode. Put interaction motion in the `prefers-reduced-motion: no-preference` block in `src/styles/global.css`. Check both themes and the 102,400-byte CSS limit with `npm test`.

Use the shared `recipeGridClass` for Recipes and Favorites. Keep the rating and Plan buttons aligned across each row, with 44px targets even on narrow phones. Literata is bundled locally for headings, not controls.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

# Kris's Kitchen

Recipes site for the family. Local-only for now.

## Before the first local build, test, dev server or preview with cf

Stop the kitchen and pilot servers first. Even `npm test` can create the new kitchen store. In the repository root, back up the entire existing `.wrangler/state` directory outside the checkout. Keep the kitchen separate from the editor under `pilot/`.

If the old kitchen store exists and `.cloudflare/state` does not, run `mkdir -p .cloudflare && test ! -e .cloudflare/state && cp -Rp .wrangler/state .cloudflare/state`. Copy the whole tree, not just SQLite files. If both stores exist, stop and preserve both; do not overwrite or combine them. Keep the original and backup until you have opened an existing week and a saved photo in the local preview.

For a fresh kitchen with neither store, install dependencies first. Run `npx cf d1 migrations apply <database-id> --local` using the D1 ID from `cloudflare.config.ts`. Keep `--local` so production is untouched. The pilot has its own transfer instructions below.

Stack: Astro + Tailwind CSS 4 + daisyUI 5 (versions pinned exactly in `package.json`), with two themes: `kk-light` and `kk-dark` (automatic via `prefers-color-scheme`).

```
npm install
npm run build
```

## Recipe data

- `src/content/recipes/` holds the three bundled recipes. Browse and the recipe and cook pages read the recipes at request time. A saved Markdown copy in R2 replaces the bundled copy with the same ID. Saved-only recipes appear in Browse, and both the regular links and older `/saved/` links still open them.
- `src/data/examples.ts` holds the old example recipes as a **test fixture**. `KK_DATA=fixture` selects them. `npm test` and `npm run e2e` set it and render fixture pages into `dist` for offline checks. Run `npm run build:fixture` before running an individual offline browser test.
- `tests/17-real-build.test.mjs` renders and scans a plain Worker build. It also saves and reads recipes through that Worker with disposable R2 and D1 storage.
- These three notes had no `approved: true` marker. The captain asked for them by name, so they are treated as approved.
- The gluten-free tag is held until the captain confirms it (the fried chicken is still open). No recipe has any tag, so there is no badge and no diet filter value.
  The titles drop the gluten-free wording until Ed or Kristina confirm each recipe (Fried Chicken, High Protein Brownies), and sources and ingredient lines stay as written.
  Instead, `glutenFreePerSource: true` on the fried chicken and the brownies (the two whose sources say so) shows one small label on the recipe page, "Gluten-free per the original recipe", not in the title.
  It adds no tag, card badge or search text, and it is not on the roast.
  The same flag also drives one "Gluten-free per source" filter chip in the Filters sheet (under "From the source"): it reads only `glutenFreePerSource`, so it shows the fried chicken and the brownies and never the roast, and nothing is inferred from ingredients or titles.
  It combines with the other filters and search like any chip, and a zero result uses the usual generic empty line. The chip is drawn only when some recipe has the flag.
  It is checked in `e2e/gf-filter.e2e.mjs` (fixture build, where Overnight Oats and Lemon Rice Bowl carry the flag as example data only) and `e2e/gf-filter-real.e2e.mjs` (builds the real recipes into a temp folder).
- `source` shows as the "Original recipe" link. `author` is stored only: no page shows credit yet.
- Cards show prep plus cooking time and any wait separately. The recipe includes a total when prep is known. Changing servings scales recognizable ingredient amounts in Ingredients and Cook, not instructions, temperatures or times.
- Favorites and Week read the current recipe catalog from the Worker. Saved recipes replace bundled copies with the same ID, and new saved recipes can be loved or planned without rebuilding. Existing ratings and planned dinners stay attached to the recipe ID when its name changes.
- The week plan offers every recipe on every dinner day. `meal` is not used there, so the brownies (a snack) can be planned like a dinner. The offline browser tests use the fixture build; the saved-catalog test runs against a separate plain Worker build.
- Plan and Week share one dinner per date. A recipe can repeat. Tonight opens today’s dinner, or Week if today is empty. Use Undo to reverse the last change.
- Sort Recipes by name, date added, time or most loved. In Favorites, Want to try is shared and independent of ratings. Cooking notes and checks belong to the signed-in person even when you change who’s rating.
- Add opens with Save link. Choose Write a recipe to enter ingredients and steps, or continue a draft. Save a draft before switching devices. An unfinished form on this device is not a shared draft.
- Cook remembers the current step in this tab. Timers count time spent away but only signal while the cooking page is running. Use a device alarm if you need a background alert.

## Browser checks

The browser checks use `google-chrome` on `PATH` on Linux, including in hosted reviews. On a Mac, they use Google Chrome in `/Applications`. Set `CHROME` to use a different executable.

## Local recipe pilot

Before starting an existing pilot on the new adapter, stop the editor and back up `pilot/.wrangler/state`. If `pilot/.cloudflare/state` does not exist, create `pilot/.cloudflare` and copy the complete state with `cp -Rp pilot/.wrangler/state pilot/.cloudflare/state`. Keep the original until you verify drafts, revisions and photos. If both stores exist, do not overwrite either.

Copy `pilot/.dev.vars.example` to `pilot/.dev.vars` and choose `PILOT_IMPORT_SECRET` and `PILOT_EDITOR_SECRET` before starting the pilot. The editor reads that file only when it starts. If you create or change the file while it is running, stop the pilot and start it again. The file stays on this computer. Signing in does not reveal it.

`npm run pilot` then starts a separate editor on 127.0.0.1, port 8788. It has its own database and photo bucket, and it does not read or write the kitchen's recipes, photos, or cooking records. There is no deploy command. Publishing a draft changes only that local copy. Timed publishing is off.

Sign in at the pilot home page with `editor@pilot.test` and the editor key to edit, or with `previewer@pilot.test` to look. The address alone does not open the editor. The key is the private `PILOT_EDITOR_SECRET`, not the sign-in secret in the pilot config. A previewer is sent to a look-only page, and that sign-in drops an earlier editor session. Signing in, including as an editor, does not allow a photo to be replaced. Only the local importer can do that. A photo address, including the editor's media file address, still requires a sign-in and is not cached for sharing.

On a recipe page, edit mode marks the title with the editor's own annotation, including whether a draft is waiting. Notes stay plain text, including a blank first line, and are saved from the notes form. That save tells the existing toolbar, so Publish waits for it. A viewer does not see that form, or a notes section when the notes are empty.

The seed is the schema only. To load the bundled recipes into an empty editor, sign in as the editor, then open `/_emdash/api/setup/dev-bypass?content=0` in that same browser. That starts the local editor session. A previewer address cannot start it. It is not a kitchen sign-in. Copy the `pilot-identity`, `pilot-editor`, and session cookies, and run `node pilot/import/run-local.mjs` with `PILOT_COOKIE` and the same `PILOT_IMPORT_SECRET` while the pilot is still running. The runner accepts only a loopback address and does not follow a redirect. A second run skips recipes that are already imported and does not replace a draft. A pilot started before timed publishing was turned off should be deleted and started again. That discards its local drafts, revisions, and copied photos. It does not touch the kitchen.

## Publishing

- `npm test` leaves the example fixture in `dist` and `.cloudflare/output`, so never deploy that output with `cf deploy --prebuilt`. Run `npm test && npm run deploy`: the deploy script rebuilds the plain site before uploading it.
- In the plain build, the Worker renders recipe and cook links; `dist` does not contain a static `recipe/` or `cook/` directory. Verify the bundled links through a local Worker before publishing.

### Roll back the Worker

1. Freeze pushes to master and pause automatic deployments. Drain or cancel pending builds. Record the active version and its bindings for diagnosis only. Use the last known-good deployment as the baseline. Compare its D1 ID, R2 bucket name and SESSION namespace ID against the generated deployment configuration, not just the names in a dry run. A rollback restores code, not data. Do not delete or recreate bindings.
2. For immediate recovery, open the kriskitchen Worker in Cloudflare Deployments and roll back to the last successful version recorded before the change. If a source deploy is needed, use a fresh checkout of the known-good revision, no fixture environment, and the existing authorized production account. Authenticate the CLI using its normal login or inject the approved deployment credential through the operator’s secret manager, never a file in the checkout. Verify the target account and kriskitchen bindings before publishing.
3. For a cf revision, use `npm ci && npm test && npm run build && npx cf deploy --prebuilt --dry-run`. Check bindings before running `npx cf deploy --prebuilt`. For the pre-cutover revision `ac1a72d` there is no deploy script. Pin the last known-good SESSION namespace in that checkout’s `wrangler.jsonc` using `"kv_namespaces": [{"binding":"SESSION","id":"<last known-good SESSION namespace ID>"}]`. Update the legacy `tests/21-wrangler-config.test.mjs` assertion to require exactly that SESSION binding instead of rejecting all KV bindings. Keep the other guards. Run `npm ci && npm test`, then build from a fresh output directory with `npm run build && npx wrangler deploy --dry-run`, verify all three bindings against the same last known-good deployment, then run `npx wrangler deploy`. Stop on any mismatch.
4. For every path, verify the active version. With caching disabled, open a known saved dinner and fetch an uploaded photo while signed in. Confirm the same private routes deny anonymous requests. Keep automatic deployments paused until master contains the restored code and bindings, the checks pass, and Workers Builds uses `npm run build` with the matching deploy command: `npx wrangler deploy` for Wrangler or `npx cf deploy --prebuilt` for cf.

import { startHarness } from './harness.mjs';

const h = await startHarness();
const { send, ev, waitFor, check } = h;
const browse = () => ev(`({
  query: document.querySelector('#search-input').value,
  url: location.pathname + location.search,
  count: document.querySelector('#recipe-count').textContent,
  filtersOpen: document.querySelector('#filter-tray').open,
})`);
const ratingFilter = () => ev(`({
  chip: document.querySelector('#chips [data-group="who"]').textContent,
  note: document.querySelector('#who-note').textContent,
})`);

try {
  // Keep the request pending until the user has searched; let the static server answer it normally.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const fetchPage = window.fetch.bind(window);
    const identityGate = new Promise((release) => { window.releaseIdentity = release; });
    window.fetch = async (url, options) => {
      if (url !== '/api/who') return fetchPage(url, options);
      window.identityPending = true;
      await identityGate;
      const response = await fetchPage(url, options);
      window.identityStatus = response.status;
      return response;
    };
  })()` });
  await send('Page.navigate', { url: `${h.base}/?who=untried` });
  if (!await waitFor('window.identityPending === true')) throw new Error('Identity lookup did not start');
  const beforeSearch = await ratingFilter();

  await ev("document.querySelector('#search-input').focus()");
  await send('Input.insertText', { text: 'tomato' });
  await ev("document.querySelector('#filters-button').click()");
  const pending = await browse();
  check('Recipes searches and opens Filters while identity is pending',
    pending.url === '/?q=tomato&who=untried' && pending.count === '2 recipes' && pending.filtersOpen, JSON.stringify(pending));
  const afterSearch = await ratingFilter();
  check('the selected rating filter says it is paused until ratings load, even after a search',
    [beforeSearch, afterSearch].every(({ chip, note }) => chip === 'Not tried yet, paused' && note.includes('paused')), JSON.stringify({ beforeSearch, afterSearch }));

  await ev('window.releaseIdentity()');
  if (!await waitFor(`window.identityStatus === 404 && !document.querySelector('#me-picker button').disabled`)) throw new Error('Local ratings did not become ready after the static response');
  const ready = await browse();
  check('starting local ratings keeps the active search and Filters open',
    ready.query === 'tomato' && ready.url === '/?q=tomato&who=untried' && ready.count === '2 recipes' && ready.filtersOpen, JSON.stringify(ready));
  const activeFilter = await ratingFilter();
  check('the rating filter is no longer shown as paused after ratings load',
    activeFilter.chip === 'Not tried yet' && !activeFilter.note.includes('paused'), JSON.stringify(activeFilter));
} catch (error) {
  check('the delayed identity journey completed', false, String(error));
} finally {
  await h.finish();
}

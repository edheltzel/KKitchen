import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import emdash from 'emdash/astro';
import { d1, r2 } from '@emdash-cms/cloudflare';

// Opt-in pilot. The kitchen's astro.config.mjs does not load this file.
export default defineConfig({
  output: 'server',
  site: 'http://127.0.0.1:8788',
  devToolbar: { enabled: false },
  adapter: cloudflare({ configPath: './wrangler.jsonc', sessionKVBindingName: 'SESSION' }),
  integrations: [
    react(),
    emdash({
      database: d1({ binding: 'DB' }),
      storage: r2({ binding: 'MEDIA' }),
      plugins: [],
      coEditing: false,
      images: false,
      siteUrl: 'http://127.0.0.1:8788',
    }),
  ],
});

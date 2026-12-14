// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  output: 'server',
  // The tests and the e2e harness read the built pages from dist/, where a static build writes them.
  build: { client: './' },
  adapter: cloudflare(),
  server: { allowedHosts: ['.ts.net'] },
  // Offline tests serve static HTML without a Worker or shared storage.
  integrations: process.env.KK_DATA === 'fixture' ? [{
    name: 'fixture-pages',
    hooks: {
      'astro:route:setup': ({ route }) => {
        if (['src/pages/favorites.astro', 'src/pages/week.astro'].includes(route.component)) route.prerender = true;
      },
    },
  }] : [],
  vite: {
    define: { 'process.env.KK_DATA': JSON.stringify(process.env.KK_DATA ?? '') },
    plugins: [tailwindcss()],
  },
});

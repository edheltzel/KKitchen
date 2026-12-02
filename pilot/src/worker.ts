import { EmDashWorker } from '@emdash-cms/cloudflare/worker';
import { deny, identityFrom, isSignIn, signIn, signInPage, type PilotGateEnv } from './gate.ts';

interface Env extends PilotGateEnv {}

// Scheduled publishing stays off. The pilot wrangler config has no cron, and this handler does not run one.
export default class PilotWorker extends EmDashWorker {
  fetch(request: Request): Response | Promise<Response> {
    const env = this.env as Env;
    const url = new URL(request.url);
    if (isSignIn(url, request.method)) {
      if (request.method === 'GET') return signInPage();
      return signIn(request, env);
    }
    // Type generation reads the schema, not recipes or photos. Scheduled publishing stays closed.
    if (url.pathname === '/_emdash/api/typegen') return super.fetch(request);
    return identityFrom(request, env).then((email) => (email ? super.fetch(request) : deny()));
  }

  scheduled(): void {}
}

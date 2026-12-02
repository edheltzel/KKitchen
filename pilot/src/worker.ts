import { EmDashWorker } from '@emdash-cms/cloudflare/worker';
import { deny, identityFrom, importAllowed, isSignIn, mayOpenEditorSession, previewLanding, signIn, signInPage, type PilotGateEnv } from './gate.ts';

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
    return identityFrom(request, env).then((email) => {
      if (!email) return deny();
      if (request.method === 'GET' && url.pathname === '/_pilot/preview') return previewLanding();
      if (!mayOpenEditorSession(url, request.method, email, env)) return deny('A previewer cannot edit or publish.');
      if (request.method === 'PUT' && url.pathname === '/api/pilot/photos' && !importAllowed(request.headers.get('x-pilot-import'), env)) {
        return deny('Only the local importer can replace a pilot photo.');
      }
      return super.fetch(request);
    });
  }

  scheduled(): void {}
}

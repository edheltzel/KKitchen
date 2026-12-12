import { EmDashWorker } from '@emdash-cms/cloudflare/worker';
import { deny, editorFrom, identityFrom, importAllowed, isPrivatePhoto, isSignIn, mayOpenEditorSession, previewLanding, privatePhotoHeaders, signIn, signInPage, withoutEditorContext, type PilotGateEnv } from './gate.ts';

interface Env extends PilotGateEnv {}

// Scheduled publishing stays off. The pilot cloudflare.config.ts has no cron, and this handler does not run one.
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
    return identityFrom(request, env).then(async (email) => {
      if (!email) return deny();
      if (request.method === 'GET' && url.pathname === '/_pilot/preview') return previewLanding();
      const editor = await editorFrom(request, env);
      if (!mayOpenEditorSession(url, editor)) return deny('A previewer cannot edit or publish.');
      if (request.method === 'PUT' && url.pathname === '/api/pilot/photos' && !importAllowed(request.headers.get('x-pilot-import'), env)) {
        return deny('Only the local importer can replace a pilot photo.');
      }
      const next = editor ? request : withoutEditorContext(request);
      const response = await super.fetch(next);
      if (!isPrivatePhoto(url)) return response;
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: privatePhotoHeaders(response.headers) });
    });
  }

  scheduled(): void {}
}

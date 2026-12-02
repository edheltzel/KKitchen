// Local sign-in sits in front of EmDash. A preview token is not an identity.
const encoder = new TextEncoder();

export interface PilotGateEnv {
  PILOT_SECRET?: string;
  PILOT_IDENTITIES?: string;
  PILOT_EDITORS?: string;
  PILOT_IMPORT_SECRET?: string;
}

const listed = (value: string | undefined): Set<string> =>
  new Set((value ?? '').split(',').map((email) => email.trim()).filter(Boolean));

const allowed = (env: PilotGateEnv): Set<string> => listed(env.PILOT_IDENTITIES);

// The sign-in form accepts every listed address. An editor session needs this separate list.
export const editorAuthorized = (email: string, env: PilotGateEnv): boolean => listed(env.PILOT_EDITORS).has(email);

const opensEditorSession = (url: URL): boolean => {
  const path = url.pathname;
  if (path === '/_emdash/api/typegen') return false;
  return path === '/_emdash' || path.startsWith('/_emdash/');
};

export const mayOpenEditorSession = (url: URL, method: string, email: string | null, env: PilotGateEnv): boolean => {
  if (!opensEditorSession(url)) return true;
  return email !== null && editorAuthorized(email, env);
};

// The sign-in form never issues this credential. A previewer cookie cannot replace a photo.
export const importAllowed = (header: string | null, env: PilotGateEnv): boolean => {
  const secret = env.PILOT_IMPORT_SECRET ?? '';
  const given = header ?? '';
  if (!secret || given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i += 1) diff |= secret.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
};

const bytesToB64 = (bytes: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(bytes)));

const b64ToBytes = (value: string): Uint8Array => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

const hmac = async (secret: string, email: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesToB64(await crypto.subtle.sign('HMAC', key, encoder.encode(email)));
};

export const signIdentity = async (email: string, secret: string): Promise<string> => {
  const body = btoa(email);
  return `${body}.${await hmac(secret, email)}`;
};

export const readIdentity = async (token: string, env: PilotGateEnv): Promise<string | null> => {
  const secret = env.PILOT_SECRET;
  if (!secret) return null;
  const split = token.split('.');
  if (split.length !== 2) return null;
  let email = '';
  try {
    email = atob(split[0]);
  } catch {
    return null;
  }
  if (!allowed(env).has(email)) return null;
  const expected = await hmac(secret, email);
  const actual = b64ToBytes(split[1]);
  const wanted = b64ToBytes(expected);
  if (actual.length !== wanted.length) return null;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ wanted[i];
  return diff === 0 ? email : null;
};

const cookieValue = (header: string | null): string | null => {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === 'pilot-identity') return rest.join('=');
  }
  return null;
};

export const identityFrom = async (request: Request, env: PilotGateEnv): Promise<string | null> => {
  const token = cookieValue(request.headers.get('cookie'));
  if (!token) return null;
  return readIdentity(decodeURIComponent(token), env);
};

export const isSignIn = (url: URL, method: string): boolean =>
  (method === 'GET' && url.pathname === '/') || (method === 'POST' && url.pathname === '/_pilot/sign-in');

export const signInPage = (): Response =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Recipe pilot sign-in</title><main><h1>Recipe pilot</h1><p>Sign in with a local editor address. This does not open the kitchen.</p><form method="post" action="/_pilot/sign-in"><label>Email <input name="email" type="email" autocomplete="username" required></label><button type="submit">Sign in</button></form></main>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } },
  );

export const signIn = async (request: Request, env: PilotGateEnv): Promise<Response> => {
  const email = String(new URLSearchParams(await request.text()).get('email') ?? '').trim();
  const secret = env.PILOT_SECRET;
  if (!secret || !allowed(env).has(email)) {
    return new Response('This pilot is for an approved local editor.', { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const token = await signIdentity(email, secret);
  return new Response(null, {
    status: 303,
    headers: {
      location: editorAuthorized(email, env) ? '/_emdash/admin' : '/_pilot/preview',
      'cache-control': 'private, no-store',
      'set-cookie': `pilot-identity=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`,
    },
  });
};

export const previewLanding = (): Response =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Recipe pilot preview</title><main><h1>Signed in to look</h1><p>Open a recipe link. This sign-in cannot edit or publish.</p></main>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } },
  );

export const deny = (message = 'Sign in to the recipe pilot.'): Response =>
  new Response(message, { status: 403, headers: { 'cache-control': 'private, no-store' } });

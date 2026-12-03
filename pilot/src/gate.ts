// Local sign-in sits in front of EmDash. A preview token is not an identity.
const encoder = new TextEncoder();

export interface PilotGateEnv {
  PILOT_SECRET?: string;
  PILOT_IDENTITIES?: string;
  PILOT_EDITORS?: string;
  PILOT_EDITOR_SECRET?: string;
  PILOT_IMPORT_SECRET?: string;
}

const listed = (value: string | undefined): Set<string> =>
  new Set((value ?? '').split(',').map((email) => email.trim()).filter(Boolean));

const allowed = (env: PilotGateEnv): Set<string> => listed(env.PILOT_IDENTITIES);

const sameSecret = (secret: string, given: string): boolean => {
  if (!secret || given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i += 1) diff |= secret.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
};

// The address list names who may edit. The key is private and is not the checked-in sign-in secret.
export const editorProofMatches = (given: string | null, env: PilotGateEnv): boolean =>
  sameSecret(env.PILOT_EDITOR_SECRET ?? '', given ?? '');

const opensEditorSession = (url: URL): boolean => {
  const path = url.pathname;
  if (path === '/_emdash/api/typegen') return false;
  return path === '/_emdash' || path.startsWith('/_emdash/');
};

export const mayOpenEditorSession = (url: URL, editor: string | null): boolean => {
  if (!opensEditorSession(url)) return true;
  return editor !== null;
};

export const isPrivatePhoto = (url: URL): boolean =>
  url.pathname.startsWith('/photos/') || url.pathname.startsWith('/_emdash/api/media/file/');

export const privatePhotoHeaders = (headers: Headers): Headers => {
  const next = new Headers(headers);
  next.set('cache-control', 'private, no-store');
  next.set('cdn-cache-control', 'no-store');
  return next;
};

// A previewer may still be holding the editor's EmDash session. Drop it before the page renders.
export const withoutEditorContext = (request: Request): Request => {
  const cookie = request.headers.get('cookie');
  if (!cookie) return request;
  const kept = cookie.split(';').map((part) => part.trim()).filter((part) => {
    const name = part.split('=')[0];
    return name !== 'astro-session' && name !== 'emdash-edit-mode';
  });
  const headers = new Headers(request.headers);
  if (kept.length) headers.set('cookie', kept.join('; '));
  else headers.delete('cookie');
  return new Request(request, { headers });
};

// The sign-in form never issues this credential. A previewer cookie cannot replace a photo.
export const importAllowed = (header: string | null, env: PilotGateEnv): boolean =>
  sameSecret(env.PILOT_IMPORT_SECRET ?? '', header ?? '');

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

const verifyToken = async (token: string, secret: string, allow: Set<string>): Promise<string | null> => {
  const split = token.split('.');
  if (split.length !== 2) return null;
  let email = '';
  try {
    email = atob(split[0]);
  } catch {
    return null;
  }
  if (!allow.has(email)) return null;
  const expected = await hmac(secret, email);
  let actual: Uint8Array;
  let wanted: Uint8Array;
  try {
    actual = b64ToBytes(split[1]);
    wanted = b64ToBytes(expected);
  } catch {
    return null;
  }
  if (actual.length !== wanted.length) return null;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ wanted[i];
  return diff === 0 ? email : null;
};

export const readIdentity = async (token: string, env: PilotGateEnv): Promise<string | null> => {
  const secret = env.PILOT_SECRET;
  if (!secret) return null;
  return verifyToken(token, secret, allowed(env));
};

const cookieValue = (header: string | null, name: string): string | null => {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [cookieName, ...rest] = part.trim().split('=');
    if (cookieName === name) return rest.join('=');
  }
  return null;
};

const decodedCookie = (header: string | null, name: string): string | null => {
  const raw = cookieValue(header, name);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
};

export const identityFrom = async (request: Request, env: PilotGateEnv): Promise<string | null> => {
  const token = decodedCookie(request.headers.get('cookie'), 'pilot-identity');
  if (!token) return null;
  return readIdentity(token, env);
};

export const editorFrom = async (request: Request, env: PilotGateEnv): Promise<string | null> => {
  const secret = env.PILOT_EDITOR_SECRET;
  if (!secret) return null;
  const token = decodedCookie(request.headers.get('cookie'), 'pilot-editor');
  if (!token) return null;
  const editor = await verifyToken(token, secret, listed(env.PILOT_EDITORS));
  const signedIn = await identityFrom(request, env);
  return editor && signedIn === editor ? editor : null;
};

export const isSignIn = (url: URL, method: string): boolean =>
  (method === 'GET' && url.pathname === '/') || (method === 'POST' && url.pathname === '/_pilot/sign-in');

export const signInPage = (): Response =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Recipe pilot sign-in</title><main><h1>Recipe pilot</h1><p>Sign in with a local address. Editing also needs the editor key from this computer. This does not open the kitchen.</p><form method="post" action="/_pilot/sign-in"><label>Email <input name="email" type="email" autocomplete="username" required></label><label>Editor key <input name="editor_key" type="password" autocomplete="current-password"></label><button type="submit">Sign in</button></form></main>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } },
  );

const expired = (name: string): string => `${name}=; Path=/; Max-Age=0; SameSite=Lax`;

export const signIn = async (request: Request, env: PilotGateEnv): Promise<Response> => {
  const form = new URLSearchParams(await request.text());
  const email = String(form.get('email') ?? '').trim();
  const secret = env.PILOT_SECRET;
  if (!secret || !allowed(env).has(email)) {
    return new Response('This pilot is for an approved local address.', { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const editor = listed(env.PILOT_EDITORS).has(email);
  if (editor && !editorProofMatches(form.get('editor_key'), env)) {
    return new Response('The editor key does not match.', { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const token = await signIdentity(email, secret);
  const headers = new Headers({ location: editor ? '/_emdash/admin' : '/_pilot/preview', 'cache-control': 'private, no-store' });
  headers.append('set-cookie', `pilot-identity=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`);
  if (editor) {
    const proof = await signIdentity(email, env.PILOT_EDITOR_SECRET ?? '');
    headers.append('set-cookie', `pilot-editor=${encodeURIComponent(proof)}; Path=/; HttpOnly; SameSite=Lax`);
  } else {
    headers.append('set-cookie', expired('pilot-editor'));
    headers.append('set-cookie', expired('astro-session'));
    headers.append('set-cookie', expired('emdash-edit-mode'));
  }
  return new Response(null, { status: 303, headers });
};

export const previewLanding = (): Response =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Recipe pilot preview</title><main><h1>Signed in to look</h1><p>Open a recipe link. This sign-in cannot edit or publish.</p></main>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } },
  );

export const deny = (message = 'Sign in to the recipe pilot.'): Response =>
  new Response(message, { status: 403, headers: { 'cache-control': 'private, no-store' } });

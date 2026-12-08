interface AccessKey extends JsonWebKey { kid: string }

const keysFor = new Map<string, Promise<AccessKey[]>>();

const certs = (team: string): Promise<AccessKey[]> => {
  let keys = keysFor.get(team);
  if (!keys) {
    keys = fetch(`https://${team}/cdn-cgi/access/certs`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`certs ${response.status}`))))
      .then((body) => (body as { keys: AccessKey[] }).keys);
    keys.catch(() => keysFor.delete(team));
    keysFor.set(team, keys);
  }
  return keys;
};

const bytes = (part: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

const json = (part: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(bytes(part)));

export const accessEmail = async (token: string | null, { team, aud }: { team: string; aud: string }): Promise<string | null> => {
  const parts = token?.split('.');
  if (!parts || parts.length !== 3 || !team || !aud) return null;
  try {
    const header = json(parts[0]);
    const claims = json(parts[1]);
    let jwk = (await certs(team)).find((key) => key.kid === header.kid);
    if (!jwk) {
      keysFor.delete(team);
      jwk = (await certs(team)).find((key) => key.kid === header.kid);
    }
    if (!jwk || header.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), signed))) return null;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Date.now() / 1000;
    if (claims.iss !== `https://${team}` || !audiences.includes(aud)) return null;
    if (typeof claims.exp !== 'number' || claims.exp < now) return null;
    return typeof claims.email === 'string' ? claims.email : null;
  } catch {
    return null;
  }
};

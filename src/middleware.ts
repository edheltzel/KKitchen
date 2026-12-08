import { defineMiddleware } from 'astro:middleware';
import { env } from 'cloudflare:workers';
import { accessEmail } from './lib/access-jwt';
import { decide, REFUSED } from './scripts/who';

export const onRequest = defineMiddleware(async (context, next) => {
  const access = context.locals.cfContext?.access;
  const token = context.request.headers.get('cf-access-jwt-assertion');
  if (!access && !token) {
    let building = false;
    try { building = !context.locals.runtime?.env; } catch { building = false; }
    if (import.meta.env.DEV || building) return next();
    return new Response(REFUSED, { status: 403 });
  }
  const email =
    (await access?.getIdentity())?.email ??
    (await accessEmail(token, { team: env.ACCESS_TEAM, aud: env.ACCESS_AUD }));
  const decision = decide(email ?? undefined);
  if (!decision.person) {
    return new Response(email ? `${REFUSED} You are signed in as ${email}.` : REFUSED, { status: 403 });
  }
  context.locals.person = decision.person;
  const response = await next();
  response.headers.set('x-kk-person', decision.person);
  response.headers.append('set-cookie', `kk-person=${decision.person}; Path=/; SameSite=Lax`);
  return response;
});

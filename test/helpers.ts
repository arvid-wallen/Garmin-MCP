import type { FetchLike } from '../src/garmin/client.js';
import type { GarminConfig, GarminSettings, HttpConfig } from '../src/config.js';

export function fakeJwt(expSecondsFromNow = 24 * 3600, extra: Record<string, unknown> = {}): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'none' })}.${enc({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow, ...extra })}.sig`;
}

export interface Call {
  method: string;
  url: URL;
  headers: Headers;
}

type Handler = (url: URL, call: Call) => Response | Promise<Response>;

/** The fake user a bearer token from fakeGarmin belongs to. */
export function userOf(call: Call): string | undefined {
  const token = call.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  try {
    return (JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { user?: string }).user;
  } catch {
    return undefined;
  }
}

/**
 * A fake Garmin API: token exchange plus path-pattern routes. `keys` maps
 * accepted Personal API keys to user names (carried in the bearer token, see
 * userOf). `tokenStatus` makes the token endpoint fail with that status.
 */
export function fakeGarmin(
  routes: Array<[RegExp, Handler]>,
  opts: { token?: () => string; keys?: Record<string, string>; tokenStatus?: number } = {},
) {
  const keys = opts.keys ?? { 'test-key': 'arvid' };
  const calls: Call[] = [];
  let tokenCount = 0;
  const fetchImpl: FetchLike = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const call = { method: init?.method ?? 'GET', url, headers: new Headers(init?.headers) };
    calls.push(call);
    if (url.pathname.endsWith('/personal-api-key/token')) {
      if (opts.tokenStatus) return new Response(null, { status: opts.tokenStatus });
      const user = keys[call.headers.get('authorization')?.replace(/^ApiKey /, '') ?? ''];
      if (!user) return new Response('bad key', { status: 401 });
      tokenCount++;
      return new Response(opts.token ? opts.token() : fakeJwt(24 * 3600, { user }), { status: 200 });
    }
    for (const [pattern, handler] of routes) {
      if (pattern.test(url.pathname)) return handler(url, call);
    }
    return new Response('not found', { status: 404 });
  };
  return { fetch: fetchImpl, calls, tokenCount: () => tokenCount };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const garminConfig: GarminConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://garmin.test',
  timeoutMs: 5000,
  timeZone: 'Europe/Stockholm',
};

const { apiKey: ownerApiKey, ...garminSettings } = garminConfig;
export const settings: GarminSettings = garminSettings;

export const httpConfig: HttpConfig = {
  garmin: settings,
  ownerApiKey,
  auth: {
    secret: 'x'.repeat(48),
    ownerPassword: 'correct horse battery',
    invites: [],
    tokenVersion: '1',
    accessTokenTtlSeconds: 3600,
    refreshTokenTtlSeconds: 86400,
    extraRedirectUris: [],
  },
  publicUrl: 'https://mcp.example.com',
};

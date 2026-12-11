/**
 * Environment configuration. Everything is read once and validated, so a
 * misconfigured deployment fails at startup with a clear message instead of
 * at the first tool call.
 */

export const DEFAULT_GARMIN_BASE_URL = 'https://personal.connectapi.garmin.com';

export interface GarminConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  /** IANA time zone used to resolve "today" and relative dates. */
  timeZone: string;
}

/** Garmin settings without a key: what the HTTP server needs to build per-user clients. */
export type GarminSettings = Omit<GarminConfig, 'apiKey'>;

/** A person invited to use the server with their own Garmin Personal API key. */
export interface Invite {
  /** Short label, e.g. "tina". Ends up in tokens; removing it revokes that person. */
  name: string;
  code: string;
}

export interface AuthConfig {
  /** Secret used to sign every OAuth artifact (client ids, codes, tokens). */
  secret: string;
  /** Password the owner types on the consent page. Undefined = no owner login. */
  ownerPassword?: string;
  /** Invite codes for people who bring their own Garmin key. */
  invites: Invite[];
  /** Bump to revoke every issued token at once. */
  tokenVersion: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  /** Redirect URIs accepted in addition to Claude's and loopback ones. */
  extraRedirectUris: string[];
}

export interface HttpConfig {
  /** Shared Garmin settings. */
  garmin: GarminSettings;
  /** The owner's key (GARMIN_PERSONAL_API_KEY). Required when OWNER_PASSWORD is set. */
  ownerApiKey?: string;
  auth: AuthConfig;
  /** Public origin, e.g. https://garmin-mcp.vercel.app. Undefined = derive from request. */
  publicUrl?: string;
}

type Env = Record<string, string | undefined>;

export class ConfigError extends Error {}

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`Missing required environment variable ${name}`);
  return value;
}

function intEnv(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new ConfigError(`${name} must be a positive integer`);
  return n;
}

export function loadGarminSettings(env: Env = process.env): GarminSettings {
  return {
    baseUrl: (env.GARMIN_PERSONAL_API_BASE_URL?.trim() || DEFAULT_GARMIN_BASE_URL).replace(/\/+$/, ''),
    timeoutMs: intEnv(env, 'GARMIN_TIMEOUT_MS', 30_000),
    timeZone: env.GARMIN_TIMEZONE?.trim() || 'Europe/Stockholm',
  };
}

export function loadGarminConfig(env: Env = process.env): GarminConfig {
  return { apiKey: required(env, 'GARMIN_PERSONAL_API_KEY'), ...loadGarminSettings(env) };
}

const INVITE_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** INVITE_CODES="tina:long-random-code,anna:another-code". */
export function parseInvites(raw: string | undefined): Invite[] {
  const invites: Invite[] = [];
  for (const entry of (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const i = entry.indexOf(':');
    const name = (i > 0 ? entry.slice(0, i) : '').trim().toLowerCase();
    const code = (i > 0 ? entry.slice(i + 1) : '').trim();
    if (!INVITE_NAME.test(name)) throw new ConfigError(`INVITE_CODES: "${name || entry.slice(0, 20)}" is not a valid name (a-z, 0-9, - and _, max 32)`);
    if (name === 'owner') throw new ConfigError('INVITE_CODES: "owner" is reserved');
    if (code.length < 12) throw new ConfigError(`INVITE_CODES: the code for "${name}" must be at least 12 characters`);
    if (invites.some((x) => x.name === name)) throw new ConfigError(`INVITE_CODES: "${name}" appears twice`);
    invites.push({ name, code });
  }
  return invites;
}

export function loadAuthConfig(env: Env = process.env): AuthConfig {
  const secret = required(env, 'AUTH_SECRET');
  if (secret.length < 32) throw new ConfigError('AUTH_SECRET must be at least 32 characters');
  const ownerPassword = env.OWNER_PASSWORD?.trim() || undefined;
  if (ownerPassword !== undefined && ownerPassword.length < 12) throw new ConfigError('OWNER_PASSWORD must be at least 12 characters');
  const invites = parseInvites(env.INVITE_CODES);
  if (!ownerPassword && invites.length === 0) throw new ConfigError('Set OWNER_PASSWORD, INVITE_CODES or both');
  if (ownerPassword && invites.some((x) => x.code === ownerPassword)) throw new ConfigError('An invite code must not equal OWNER_PASSWORD');
  return {
    secret,
    ownerPassword,
    invites,
    tokenVersion: env.TOKEN_VERSION?.trim() || '1',
    accessTokenTtlSeconds: intEnv(env, 'ACCESS_TOKEN_TTL_SECONDS', 3600),
    refreshTokenTtlSeconds: intEnv(env, 'REFRESH_TOKEN_TTL_SECONDS', 60 * 60 * 24 * 30),
    extraRedirectUris: (env.EXTRA_REDIRECT_URIS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export function loadPublicUrl(env: Env = process.env): string | undefined {
  const explicit = env.PUBLIC_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.RAILWAY_PUBLIC_DOMAIN) return `https://${env.RAILWAY_PUBLIC_DOMAIN}`;
  return undefined;
}

export function loadHttpConfig(env: Env = process.env): HttpConfig {
  const auth = loadAuthConfig(env);
  const ownerApiKey = env.GARMIN_PERSONAL_API_KEY?.trim() || undefined;
  if (auth.ownerPassword && !ownerApiKey) throw new ConfigError('OWNER_PASSWORD is set, so GARMIN_PERSONAL_API_KEY is required');
  return { garmin: loadGarminSettings(env), ownerApiKey, auth, publicUrl: loadPublicUrl(env) };
}

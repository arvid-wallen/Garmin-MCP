import { describe, expect, it } from 'vitest';

import { ConfigError, loadHttpConfig, parseInvites } from '../src/config.js';

const base = { AUTH_SECRET: 's'.repeat(40) };

describe('config', () => {
  it('parses invite codes', () => {
    expect(parseInvites(' Tina:abcdefghijkl , syster:mnopqrstuvwx:yz ')).toEqual([
      { name: 'tina', code: 'abcdefghijkl' },
      { name: 'syster', code: 'mnopqrstuvwx:yz' },
    ]);
    expect(parseInvites(undefined)).toEqual([]);
  });

  it('rejects bad invite codes', () => {
    expect(() => parseInvites('tina:short')).toThrow(ConfigError);
    expect(() => parseInvites('no-code-here')).toThrow(ConfigError);
    expect(() => parseInvites('owner:abcdefghijkl')).toThrow(/reserved/);
    expect(() => parseInvites('a:abcdefghijkl,a:mnopqrstuvwx')).toThrow(/twice/);
  });

  it('needs an owner key with an owner password, and at least one login', () => {
    expect(() => loadHttpConfig({ ...base, OWNER_PASSWORD: 'p'.repeat(12) })).toThrow(/GARMIN_PERSONAL_API_KEY/);
    expect(() => loadHttpConfig(base)).toThrow(/OWNER_PASSWORD, INVITE_CODES/);
    const inviteOnly = loadHttpConfig({ ...base, INVITE_CODES: 'tina:abcdefghijkl' });
    expect(inviteOnly.ownerApiKey).toBeUndefined();
    expect(inviteOnly.auth.invites).toHaveLength(1);
    const both = loadHttpConfig({ ...base, OWNER_PASSWORD: 'p'.repeat(12), GARMIN_PERSONAL_API_KEY: 'k', INVITE_CODES: 'tina:abcdefghijkl' });
    expect(both.ownerApiKey).toBe('k');
  });
});

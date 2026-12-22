import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
vi.mock('../db/database', () => ({ getDatabase: vi.fn(async () => ({})) }));
vi.mock('../db/repositories/saic.repository', () => ({
  SaicRepository: class {
    getAccount() { return { id: 1, username: 'a@b.c', password_enc: 'x', region: 'il' }; }
    saveToken() { /* not persisted in tests */ }
  },
}));
vi.mock('./credentials', () => ({ decryptCredential: () => 'secret' }));

import { clearSaicToken, withSaicAuth } from './auth';
import { SAIC_RELOGIN_DELAY_MS } from './config';
import { SaicApiError, SaicAuthError, SaicSessionPausedError } from './errors';

describe('withSaicAuth', () => {
  let logins: number;
  let loginCode: number;
  /** The only token SAIC accepts; changing it simulates another client logging in. */
  let validToken: string;

  const call = vi.fn(async ({ token }: { token: string }) => {
    if (token !== validToken) throw new SaicAuthError('SAIC API returned 401');
    return token;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    clearSaicToken();
    call.mockClear();
    logins = 0;
    loginCode = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      logins++;
      if (loginCode === 0) validToken = `token-${logins}`;
      return new Response(JSON.stringify({
        code: loginCode,
        data: { access_token: validToken, expires_in: 15_552_000, user_id: 'u' },
      }));
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reuses the token while it is accepted', async () => {
    await withSaicAuth(call);
    await withSaicAuth(call);
    expect(logins).toBe(1);
  });

  it('logs in again and retries when the session was taken over', async () => {
    await withSaicAuth(call);
    validToken = 'phone';
    await expect(withSaicAuth(call)).resolves.toBe('token-2');
    expect(logins).toBe(2);
  });

  it('logs in once when parallel requests are both rejected', async () => {
    await withSaicAuth(call);
    validToken = 'phone';
    await Promise.all([withSaicAuth(call), withSaicAuth(call)]);
    expect(logins).toBe(2);
  });

  it('holds background re-login for the delay, then recovers', async () => {
    await withSaicAuth(call);
    validToken = 'phone';
    await expect(withSaicAuth(call, { background: true })).rejects.toThrow('401');
    await expect(withSaicAuth(call, { background: true })).rejects.toBeInstanceOf(SaicSessionPausedError);
    expect(logins).toBe(1);

    vi.setSystemTime(Date.now() + SAIC_RELOGIN_DELAY_MS);
    await expect(withSaicAuth(call, { background: true })).resolves.toBe('token-2');
  });

  it('lets a user request end the background pause', async () => {
    await withSaicAuth(call);
    validToken = 'phone';
    await expect(withSaicAuth(call, { background: true })).rejects.toThrow('401');
    await withSaicAuth(call);
    await expect(withSaicAuth(call, { background: true })).resolves.toBe('token-2');
  });

  it('does not repeat a failed login', async () => {
    loginCode = 1;
    await expect(withSaicAuth(call)).rejects.toBeInstanceOf(SaicAuthError);
    expect(logins).toBe(1);
  });

  it('does not retry other errors', async () => {
    const failing = vi.fn(async () => { throw new SaicApiError('vehicle error', 500); });
    await expect(withSaicAuth(failing)).rejects.toThrow('vehicle error');
    expect(failing).toHaveBeenCalledTimes(1);
  });
});

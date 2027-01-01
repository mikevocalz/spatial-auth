import { createPicoServerVerifier } from '../pico-server';
const options = {
  expectedAppId: 'pico-app-123',
  now: () => 1000,
  exchangeAndConsume: jest.fn(async () => ({
    openUid: 'pico-openuid-001',
    appId: 'pico-app-123',
    codeConsumed: true as const,
    expiresAt: 2000
  }))
};
describe('PICO backend verification contract', () => {
  beforeEach(() => options.exchangeAndConsume.mockClear());
  it.each([NaN, Infinity, -Infinity])('rejects identity when the clock returns %s', async invalid => {
    await expect(createPicoServerVerifier({ ...options, now: () => invalid })('pico-auth-code'))
      .rejects.toThrow('PICO identity proof rejected');
  });
  it('accepts only an attested, consumed code scoped to this app', async () => {
    expect(await createPicoServerVerifier(options)('pico-auth-code')).toEqual({
      subject: 'pico-openuid-001', name: undefined
    });
    expect(options.exchangeAndConsume).toHaveBeenCalledWith({
      authCode: 'pico-auth-code', expectedAppId: 'pico-app-123'
    });
  });
  it('rejects incorrect app scope or expired code', async () => {
    await expect(createPicoServerVerifier({ ...options, exchangeAndConsume: async () => ({
      openUid: 'someone', appId: 'another-app', codeConsumed: true, expiresAt: 2000
    }) })('pico-auth-code')).rejects.toThrow('rejected');
    await expect(createPicoServerVerifier({ ...options, exchangeAndConsume: async () => ({
      openUid: 'someone', appId: 'pico-app-123', codeConsumed: true, expiresAt: 999
    }) })('pico-auth-code')).rejects.toThrow('rejected');
  });
  it('rejects failed proof consumption without attempting profile fallback', async () => {
    await expect(createPicoServerVerifier({ ...options, exchangeAndConsume: async () => ({
      openUid: 'someone', appId: 'pico-app-123', codeConsumed: false as true, expiresAt: 2000
    }) })('pico-auth-code')).rejects.toThrow('rejected');
  });
  it('does not exchange blank codes', async () => {
    await expect(createPicoServerVerifier(options)('')).rejects.toThrow('Invalid');
    expect(options.exchangeAndConsume).not.toHaveBeenCalled();
  });
});

import { createPicoOpenApiExchange } from '../pico-server';

type Call = { url: string; body: URLSearchParams };
function fakeFetch(responses: unknown[], status = 200) {
  const calls: Call[] = [];
  const fn = jest.fn(async (url: string, init: { body: string }) => {
    calls.push({ url, body: new URLSearchParams(init.body) });
    const next = responses.shift();
    return { ok: status >= 200 && status < 300, json: async () => next } as Response;
  });
  return { fn: fn as unknown as typeof fetch, calls };
}
// Shapes captured from a real PICO sign-in (values replaced).
const tokenOk = { message: 'success', data: {
  error_code: 0, description: '', access_token: 'at-1', open_id: 'oid-1', expires_in: 7200,
  refresh_token: 'rt-1', refresh_expires_in: 2592000, scope: 'user_info', session_index: 's', log_id: 'l'
} };
const AVATAR = 'https://cdn.example.invalid/avatar/oid-1.png';
const profileOk = { message: 'success', data: {
  error_code: 0, description: '', open_id: 'oid-1', nickname: 'Pat', avatar: AVATAR, client_key: 'pico-app-123', log_id: 'l'
} };
const base = { appId: 'pico-app-123', appSecret: 'server-secret', now: () => 1_000 };

describe('PICO open API exchange', () => {
  it('redeems the code, then reads the profile, and attests app scope and expiry', async () => {
    const { fn, calls } = fakeFetch([tokenOk, profileOk]);
    const exchange = createPicoOpenApiExchange({ ...base, fetch: fn });
    await expect(exchange({ authCode: 'code-1', expectedAppId: 'pico-app-123' })).resolves.toEqual({
      openUid: 'oid-1', appId: 'pico-app-123', expiresAt: 1_000 + 7_200_000, codeConsumed: true,
      displayName: 'Pat', avatarUrl: AVATAR, scopes: ['user_info']
    });
    expect(calls[0].url).toBe('https://open-global.picoxr.com/passport/open/access_token/');
    expect(Object.fromEntries(calls[0].body)).toEqual({
      client_key: 'pico-app-123', client_secret: 'server-secret', code: 'code-1', grant_type: 'authorization_code'
    });
    expect(calls[1].url).toBe('https://open-global.picoxr.com/passport/open/userinfo/');
    expect(Object.fromEntries(calls[1].body)).toEqual({ open_id: 'oid-1', access_token: 'at-1' });
  });

  it('works end to end through the verifier', async () => {
    const { fn } = fakeFetch([tokenOk, profileOk]);
    const verify = createPicoServerVerifier({
      expectedAppId: 'pico-app-123', now: () => 2_000,
      exchangeAndConsume: createPicoOpenApiExchange({ ...base, fetch: fn })
    });
    await expect(verify('code-1')).resolves.toEqual({ subject: 'oid-1', name: 'Pat', image: AVATAR, scopes: ['user_info'] });
  });

  it('uses the mainland China host when asked', async () => {
    const { fn, calls } = fakeFetch([tokenOk, profileOk]);
    await createPicoOpenApiExchange({ ...base, region: 'chinaMainland', fetch: fn })({ authCode: 'c', expectedAppId: 'pico-app-123' });
    expect(calls[0].url.startsWith('https://openid.picovr.com/')).toBe(true);
  });

  it.each([
    ['expired code (PICO 10007)', [{ message: 'error', data: { error_code: 10007, description: 'Authorization code expired' } }]],
    ['missing open_id', [{ message: 'success', data: { error_code: 0, access_token: 'at', expires_in: 7200 } }]],
    ['non-positive expiry', [{ message: 'success', data: { error_code: 0, access_token: 'at', open_id: 'o', expires_in: 0 } }]],
    ['profile for another user', [tokenOk, { message: 'success', data: { error_code: 0, open_id: 'someone-else' } }]],
    ['profile error', [tokenOk, { message: 'error', data: { error_code: 10008 } }]],
    ['malformed body', [null]]
  ])('fails closed on %s', async (_label, responses) => {
    const { fn } = fakeFetch(responses as unknown[]);
    await expect(createPicoOpenApiExchange({ ...base, fetch: fn })({ authCode: 'c', expectedAppId: 'pico-app-123' }))
      .rejects.toThrow();
  });

  it('fails closed on HTTP errors and wrong app scope without calling PICO', async () => {
    const http = fakeFetch([tokenOk], 503);
    await expect(createPicoOpenApiExchange({ ...base, fetch: http.fn })({ authCode: 'c', expectedAppId: 'pico-app-123' }))
      .rejects.toThrow('unavailable');
    const scoped = fakeFetch([tokenOk, profileOk]);
    await expect(createPicoOpenApiExchange({ ...base, fetch: scoped.fn })({ authCode: 'c', expectedAppId: 'other-app' }))
      .rejects.toThrow('scope');
    expect(scoped.calls).toHaveLength(0);
  });

  it('rejects a replayed code before contacting PICO when claimCode is supplied', async () => {
    const used = new Set<string>();
    const claimCode = async (code: string) => (used.has(code) ? false : (used.add(code), true));
    const { fn, calls } = fakeFetch([tokenOk, profileOk]);
    const exchange = createPicoOpenApiExchange({ ...base, fetch: fn, claimCode });
    await exchange({ authCode: 'code-1', expectedAppId: 'pico-app-123' });
    await expect(exchange({ authCode: 'code-1', expectedAppId: 'pico-app-123' })).rejects.toThrow('already used');
    expect(calls).toHaveLength(2);
  });

  it('rejects a profile PICO issued to a different app', async () => {
    const crossed = { message: 'success', data: { ...profileOk.data, client_key: 'someone-elses-app' } };
    const { fn } = fakeFetch([tokenOk, crossed]);
    await expect(createPicoOpenApiExchange({ ...base, fetch: fn })({ authCode: 'c', expectedAppId: 'pico-app-123' }))
      .rejects.toThrow('app mismatch');
  });

  it.each([
    ['plain http', 'http://cdn.example.invalid/a.png'],
    ['javascript URL', 'javascript:alert(1)'],
    ['not a URL', 'avatar.png'],
    ['empty', ''],
  ])('drops a %s avatar but keeps the identity', async (_label, avatar) => {
    const { fn } = fakeFetch([tokenOk, { message: 'success', data: { ...profileOk.data, avatar } }]);
    const r = await createPicoOpenApiExchange({ ...base, fetch: fn })({ authCode: 'c', expectedAppId: 'pico-app-123' });
    expect(r.openUid).toBe('oid-1');
    expect(r.avatarUrl).toBeUndefined();
  });

  it('accepts a profile without client_key and without a nickname or avatar', async () => {
    const bare = { message: 'success', data: { error_code: 0, open_id: 'oid-1' } };
    const { fn } = fakeFetch([{ message: 'success', data: { ...tokenOk.data, scope: '' } }, bare]);
    await expect(createPicoOpenApiExchange({ ...base, fetch: fn })({ authCode: 'c', expectedAppId: 'pico-app-123' }))
      .resolves.toMatchObject({ openUid: 'oid-1', displayName: undefined, avatarUrl: undefined, scopes: [] });
  });

  it('refuses to start without server credentials', () => {
    expect(() => createPicoOpenApiExchange({ appId: 'a', appSecret: ' ' })).toThrow('not configured');
  });
});

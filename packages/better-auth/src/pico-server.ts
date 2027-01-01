import type { VerifiedXRIdentity } from './types';

export type AttestedPicoIdentity = {
  openUid: string;
  appId: string;
  /** Server-attested expiration, not any value copied from client body. */
  expiresAt: number;
  /** True only if the backend has consumed this authorization code once. */
  codeConsumed: true;
  displayName?: string;
};
export type PicoServerCodeExchange = (input: {
  authCode: string;
  expectedAppId: string;
}) => Promise<AttestedPicoIdentity>;

/** PICO account service hosts (PICO developer docs, "Account linking"). */
export const PICO_OPEN_API_HOSTS = {
  global: 'https://open-global.picoxr.com',
  chinaMainland: 'https://openid.picovr.com'
} as const;

type PicoEnvelope = { message?: unknown; data?: Record<string, unknown> };

/**
 * PICO's documented server-to-server authorization-code exchange:
 * POST /passport/open/access_token/ (client_key + client_secret + code), then
 * POST /passport/open/userinfo/ with the returned open_id and access_token.
 *
 * The open_id comes only from PICO's response, never from the device. PICO
 * rejects a reused code; pass `claimCode` to also enforce single use in
 * your own store (it must atomically return true only the first time).
 * Keep `appSecret` server-side.
 */
export function createPicoOpenApiExchange(options: {
  appId: string;
  appSecret: string;
  region?: keyof typeof PICO_OPEN_API_HOSTS;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  claimCode?: (authCode: string) => Promise<boolean>;
}): PicoServerCodeExchange {
  const { appId, appSecret, region = 'global', now = Date.now, timeoutMs = 10_000, claimCode } = options;
  const doFetch = options.fetch ?? globalThis.fetch;
  if (!appId?.trim() || !appSecret?.trim()) throw new Error('PICO server verification is not configured');
  if (!doFetch) throw new Error('PICO server verification requires fetch');
  const base = PICO_OPEN_API_HOSTS[region];
  if (!base) throw new Error('Unknown PICO region');

  async function post(path: string, form: Record<string, string>): Promise<Record<string, unknown>> {
    const response = await doFetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(form).toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) throw new Error('PICO service unavailable');
    const body = (await response.json()) as PicoEnvelope;
    const data = body?.data;
    if (!data || typeof data !== 'object' || body.message !== 'success' ||
        (data.error_code !== undefined && data.error_code !== 0)) {
      throw new Error('PICO rejected the request');
    }
    return data;
  }
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

  return async ({ authCode, expectedAppId }) => {
    if (expectedAppId !== appId) throw new Error('PICO app scope mismatch');
    if (claimCode && (await claimCode(authCode)) !== true) throw new Error('PICO authorization code already used');
    const token = await post('/passport/open/access_token/', {
      client_key: appId, client_secret: appSecret, code: authCode, grant_type: 'authorization_code'
    });
    const accessToken = text(token.access_token);
    const openId = text(token.open_id);
    const expiresIn = Number(token.expires_in);
    if (!accessToken || !openId || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new Error('PICO token response incomplete');
    }
    const issuedAt = now();
    const profile = await post('/passport/open/userinfo/', { open_id: openId, access_token: accessToken });
    if (text(profile.open_id) !== openId) throw new Error('PICO profile does not match token');
    return {
      openUid: openId,
      appId, // the code was redeemed with this app's client_key, so PICO scoped it to this app
      expiresAt: issuedAt + expiresIn * 1000,
      codeConsumed: true,
      displayName: text(profile.nickname)
    };
  };
}

/**
 * Makes an app-provided, developer-approved PICO S2S exchange usable as a
 * Spatial Auth verifier. This does not invent a token URL or accept openUid
 * from the device. The host must make consumption atomic and one-time.
 */
export function createPicoServerVerifier(options: {
  expectedAppId: string;
  exchangeAndConsume: PicoServerCodeExchange;
  now?: () => number;
}): (authCode: string) => Promise<VerifiedXRIdentity> {
  const { expectedAppId, exchangeAndConsume, now = Date.now } = options;
  if (!expectedAppId?.trim() || !exchangeAndConsume) throw new Error('PICO server verification is not configured');
  return async (authCode: string) => {
    if (!authCode?.trim() || authCode.length > 8192) throw new Error('Invalid PICO authorization code');
    try {
      const result = await exchangeAndConsume({ authCode, expectedAppId });
      const timestamp = now();
      if (!Number.isFinite(timestamp) || !result || result.appId !== expectedAppId ||
          !result.openUid?.trim() || result.openUid.length > 256 ||
          result.codeConsumed !== true || !Number.isFinite(result.expiresAt) ||
          result.expiresAt <= timestamp) {
        throw new Error('PICO identity proof rejected');
      }
      return { subject: result.openUid, name: result.displayName };
    } catch {
      throw new Error('PICO identity proof rejected');
    }
  };
}

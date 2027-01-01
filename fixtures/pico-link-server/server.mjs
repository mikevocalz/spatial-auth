// Local Better Auth server for testing account linking from a PICO headset.
// Email/password sign-up plus spatial-auth with the real PICO code exchange.
// Credentials come from the repo's gitignored .env; nothing is logged.
//   npm run build && node fixtures/pico-link-server/server.mjs
//   adb -s <headset> reverse tcp:3000 tcp:3000
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { toNodeHandler } from 'better-auth/node';
import { spatialAuth } from '../../packages/better-auth/build/src/server.js';
import { createPicoOpenApiExchange, createPicoServerVerifier } from '../../packages/better-auth/build/src/pico-server.js';

const root = new URL('../../', import.meta.url);
const env = Object.fromEntries(readFileSync(new URL('.env', root), 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const appId = env.PICO_PLATFORM_APP_ID, appSecret = env.PICO_PLATFORM_APP_SECRET;
if (!appId || !appSecret) throw new Error('PICO_PLATFORM_APP_ID / PICO_PLATFORM_APP_SECRET missing from .env');

// PICO_LOG_SHAPE=1 logs the field names and value types (never values) of
// PICO's account-service responses, to see what a real sign-in returns.
if (process.env.PICO_LOG_SHAPE === '1') {
  const realFetch = globalThis.fetch;
  const shape = v => v === null ? 'null' : Array.isArray(v) ? `array(${v.length})`
    : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
    : typeof v === 'string' ? `string(${v.length})` : typeof v;
  globalThis.fetch = async (url, init) => {
    const res = await realFetch(url, init);
    if (/picoxr\.com|picovr\.com/.test(String(url))) {
      res.clone().json().then(b => console.log('PICO', new URL(String(url)).pathname, JSON.stringify(shape(b))), () => {});
    }
    return res;
  };
}

const PORT = Number(process.env.PORT ?? 3000);
const dbPath = new URL('fixtures/pico-link-server/link-test.sqlite', root).pathname;
const db = new DatabaseSync(dbPath);
const claimed = new Set(); // single-process replay guard for this test server
const options = {
  database: db,
  baseURL: `http://localhost:${PORT}`,
  secret: env.BETTER_AUTH_SECRET || 'local-link-test-secret-not-for-production-000',
  trustedOrigins: [`http://localhost:${PORT}`, 'expopico://'],
  logger: { level: 'warn' },
  emailAndPassword: { enabled: true, autoSignIn: true },
  account: { accountLinking: { enabled: true } },
  plugins: [spatialAuth({
    // SQLite: confirm UNIQUE(providerId, accountId) exists before binding identities.
    verifyAccountBindingConstraints: async () => db.prepare("PRAGMA index_list('account')").all()
      .some(index => index.unique && !index.partial && JSON.stringify(
        db.prepare(`PRAGMA index_info('${index.name}')`).all().map(f => f.name)) === '["providerId","accountId"]'),
    verifyPicoAuthCode: createPicoServerVerifier({
      expectedAppId: appId,
      exchangeAndConsume: createPicoOpenApiExchange({
        appId, appSecret,
        region: env.PICO_REGION === 'chinaMainland' ? 'chinaMainland' : 'global',
        claimCode: async code => (claimed.has(code) ? false : (claimed.add(code), true)),
      }),
    }),
  })],
};
await (await getMigrations(options)).runMigrations();
const auth = betterAuth(options);
const handler = toNodeHandler(auth);

http.createServer((req, res) => {
  const started = Date.now();
  res.on('finish', () => console.log(`${new Date().toISOString()} ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started} ms)`));
  if (req.url === '/health') { res.end('ok'); return; }
  handler(req, res);
}).listen(PORT, '127.0.0.1', () => console.log(`link test server on http://127.0.0.1:${PORT} (db ${dbPath.split('/').pop()})`));

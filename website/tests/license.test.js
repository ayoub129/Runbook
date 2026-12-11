import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, webcrypto } from 'node:crypto';
import { createLicenseHandlers, corsHeaders } from '../lib/license.js';
import { checkoutUrl, withCheckoutLink } from '../lib/checkout.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const env = {
  CREEM_API_KEY: 'creem_test_secret',
  CREEM_TEST_MODE: 'true',
  LICENSE_SIGNING_KEY: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
};
const origin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const request = (path, body, headers = {}) => new Request('http://localhost:3000/api/license/' + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', origin, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body)
});
function creem(status, body, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

// Same check the extension runs in license.js.
async function verify(token) {
  const [body, signature] = token.split('.');
  const key = await webcrypto.subtle.importKey('jwk', publicKey.export({ format: 'jwk' }),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key,
    Buffer.from(signature, 'base64url'), new TextEncoder().encode(body));
  return ok ? JSON.parse(Buffer.from(body, 'base64url').toString()) : null;
}

test('activates through Creem with the secret key and returns a token the extension can verify', async () => {
  const calls = [];
  const { activate } = createLicenseHandlers({
    env, now: () => 1000, fetchImpl: creem(200, { status: 'active', instance: { id: 'ins_1' } }, calls)
  });
  const response = await activate(request('activate', { key: 'ABCD-1234-EFGH', instanceName: 'Chrome' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  const { token, instanceId } = await response.json();
  assert.equal(instanceId, 'ins_1');
  assert.deepEqual(await verify(token), { v: 1, plan: 'pro', instance: 'ins_1', issuedAt: 1000 });
  assert.equal(calls[0].url, 'https://test-api.creem.io/v1/licenses/activate');
  assert.equal(calls[0].init.headers['x-api-key'], 'creem_test_secret');
  assert.deepEqual(JSON.parse(calls[0].init.body), { key: 'ABCD-1234-EFGH', instance_name: 'Chrome' });
});

test('a tampered token fails verification', async () => {
  const { activate } = createLicenseHandlers({ env, fetchImpl: creem(200, { status: 'active', instance: { id: 'ins_1' } }) });
  const { token } = await (await activate(request('activate', { key: 'ABCD-1234-EFGH' }))).json();
  const [, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ v: 1, plan: 'pro', instance: 'other', issuedAt: 1 })).toString('base64url');
  assert.equal(await verify(forged + '.' + signature), null);
});

test('invalid, inactive and over-limit keys get no token', async () => {
  for (const [status, body, pattern] of [
    [404, { message: 'not found' }, /not valid/],
    [200, { status: 'inactive', instance: { id: 'ins_1' } }, /not valid/],
    [403, { message: 'Activation limit reached' }, /maximum number/]
  ]) {
    const { activate } = createLicenseHandlers({ env, fetchImpl: creem(status, body) });
    const response = await activate(request('activate', { key: 'ABCD-1234-EFGH' }));
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.match(data.error, pattern);
    assert.equal(data.token, undefined);
  }
});

test('keys for another product are refused when CREEM_PRODUCT_ID is set', async () => {
  const { activate } = createLicenseHandlers({
    env: { ...env, CREEM_PRODUCT_ID: 'prod_runbook' },
    fetchImpl: creem(200, { status: 'active', product_id: 'prod_other', instance: { id: 'ins_1' } })
  });
  assert.equal((await activate(request('activate', { key: 'ABCD-1234-EFGH' }))).status, 400);
});

test('bad input never reaches Creem', async () => {
  const { activate } = createLicenseHandlers({ env, fetchImpl: () => assert.fail('Creem called') });
  for (const body of [{}, { key: 'a b' }, { key: { $ne: 1 } }, '{', JSON.stringify({ key: 'x'.repeat(3000) })]) {
    assert.equal((await activate(request('activate', body))).status, 400);
  }
});

test('requests from web pages are refused; extension origins can be pinned', async () => {
  const { activate, preflight } = createLicenseHandlers({ env, fetchImpl: () => assert.fail('Creem called') });
  assert.equal((await activate(request('activate', { key: 'ABCD-1234' }, { origin: 'https://evil.test' }))).status, 403);
  assert.equal((await preflight(request('activate', {}, { origin: 'https://evil.test' }))).status, 403);
  assert.equal((await preflight(request('activate', {}))).status, 204);
  assert.equal(corsHeaders(origin, { EXTENSION_ORIGINS: 'chrome-extension://other' }), null);
  assert.ok(corsHeaders(origin, { EXTENSION_ORIGINS: 'chrome-extension://other, ' + origin }));
});

test('missing configuration and network failures are reported without details', async () => {
  const unset = createLicenseHandlers({ env: { CREEM_API_KEY: '' }, fetchImpl: () => assert.fail() });
  assert.equal((await unset.activate(request('activate', { key: 'ABCD-1234' }))).status, 503);
  const offline = createLicenseHandlers({ env, fetchImpl: async () => { throw Error('secret detail'); } });
  const response = await offline.activate(request('activate', { key: 'ABCD-1234' }));
  assert.equal(response.status, 502);
  assert.ok(!(await response.text()).includes('secret detail'));
});

test('deactivates the instance through Creem', async () => {
  const calls = [];
  const { deactivate } = createLicenseHandlers({ env, fetchImpl: creem(200, { status: 'inactive' }, calls) });
  const response = await deactivate(request('deactivate', { key: 'ABCD-1234', instanceId: 'ins_1' }));
  assert.equal(response.status, 200);
  assert.equal(calls[0].url, 'https://test-api.creem.io/v1/licenses/deactivate');
  assert.deepEqual(JSON.parse(calls[0].init.body), { key: 'ABCD-1234', instance_id: 'ins_1' });
});

test('checkout button only links to Creem', () => {
  const html = '<a class="button primary" id="buy-pro" href="#pricing" data-checkout-url="">Buy Pro</a>';
  assert.equal(checkoutUrl('https://creem.io/payment/prod_123'), 'https://creem.io/payment/prod_123');
  assert.equal(checkoutUrl('https://evil.test/creem.io'), null);
  assert.equal(checkoutUrl('javascript:alert(1)'), null);
  assert.match(withCheckoutLink(html, 'https://creem.io/payment/prod_123'), /href="https:\/\/creem\.io\/payment\/prod_123"/);
  assert.match(withCheckoutLink(html, ''), /disabled>Purchases open soon/);
});

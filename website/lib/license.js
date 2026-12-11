import { createPrivateKey, sign } from 'node:crypto';

// License activation for the Runbook Pack extension.
//
// The extension never sees the Creem API key. It sends the buyer's license key
// here; this server asks Creem to activate it, then returns a token signed with
// LICENSE_SIGNING_KEY. The extension checks that signature with the matching
// public key, so it can trust "Pro" offline after one successful activation.
//
// Creem endpoints used (confirm them in your Creem dashboard's API reference):
//   POST {base}/v1/licenses/activate    { key, instance_name } -> { status, instance: { id } }
//   POST {base}/v1/licenses/deactivate  { key, instance_id }
const creemBase = env => env.CREEM_TEST_MODE === 'true' ? 'https://test-api.creem.io' : 'https://api.creem.io';
const maxBody = 2000;

export function corsHeaders(origin, env = process.env) {
  const allowed = (env.EXTENSION_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean);
  const ok = origin && (allowed.length ? allowed.includes(origin) : origin.startsWith('chrome-extension://'));
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  } : null;
}

function reply(status, body, cors) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(cors ?? {}) } });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > maxBody) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function cleanKey(value) {
  return typeof value === 'string' && /^[A-Za-z0-9-]{8,200}$/.test(value.trim()) ? value.trim() : null;
}

export function signLicense(payload, privateKeyBase64) {
  const key = createPrivateKey({ key: Buffer.from(privateKeyBase64, 'base64'), format: 'der', type: 'pkcs8' });
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  // IEEE P1363 (raw r||s) is the signature format WebCrypto verifies.
  const signature = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return body + '.' + signature;
}

async function callCreem(path, body, env, fetchImpl) {
  const response = await fetchImpl(creemBase(env) + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': env.CREEM_API_KEY },
    body: JSON.stringify(body)
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    // Treated as a failed call below.
  }
  return { ok: response.ok, status: response.status, data };
}

export function createLicenseHandlers({ env = process.env, fetchImpl = fetch, now = () => Date.now() } = {}) {
  function preflight(request) {
    const cors = corsHeaders(request.headers.get('origin'), env);
    return cors ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
  }

  async function activate(request) {
    const cors = corsHeaders(request.headers.get('origin'), env);
    if (!cors) return reply(403, { error: 'This request is not allowed.' });
    if (!env.CREEM_API_KEY || !env.LICENSE_SIGNING_KEY) {
      return reply(503, { error: 'License activation is not set up yet. Please try again later.' }, cors);
    }
    const input = await readJson(request);
    const key = cleanKey(input?.key);
    if (!key) return reply(400, { error: 'Enter the license key from your purchase email.' }, cors);
    const instanceName = typeof input.instanceName === 'string' ? input.instanceName.slice(0, 100) : 'Chrome';

    let result;
    try {
      result = await callCreem('/v1/licenses/activate', { key, instance_name: instanceName }, env, fetchImpl);
    } catch {
      return reply(502, { error: 'Could not reach the license service. Check your connection and try again.' }, cors);
    }
    const license = result.data;
    const instanceId = license?.instance?.id;
    if (!result.ok || license?.status !== 'active' || typeof instanceId !== 'string') {
      const limit = result.status === 403 || /limit/i.test(String(license?.message ?? ''));
      return reply(400, {
        error: limit
          ? 'This key is already active on the maximum number of browsers. Deactivate it on another browser first.'
          : 'This license key is not valid or is no longer active.'
      }, cors);
    }
    if (env.CREEM_PRODUCT_ID && license.product_id && license.product_id !== env.CREEM_PRODUCT_ID) {
      return reply(400, { error: 'This license key is for a different product.' }, cors);
    }

    const token = signLicense({ v: 1, plan: 'pro', instance: instanceId, issuedAt: now() }, env.LICENSE_SIGNING_KEY);
    return reply(200, { token, instanceId }, cors);
  }

  async function deactivate(request) {
    const cors = corsHeaders(request.headers.get('origin'), env);
    if (!cors) return reply(403, { error: 'This request is not allowed.' });
    if (!env.CREEM_API_KEY) return reply(503, { error: 'License service is not set up yet.' }, cors);
    const input = await readJson(request);
    const key = cleanKey(input?.key);
    const instanceId = typeof input?.instanceId === 'string' && input.instanceId.length <= 200 ? input.instanceId : null;
    if (!key || !instanceId) return reply(400, { error: 'Missing license details.' }, cors);
    try {
      const result = await callCreem('/v1/licenses/deactivate', { key, instance_id: instanceId }, env, fetchImpl);
      if (!result.ok) return reply(400, { error: 'Could not deactivate this key. It may already be inactive.' }, cors);
    } catch {
      return reply(502, { error: 'Could not reach the license service. Check your connection and try again.' }, cors);
    }
    return reply(200, { ok: true }, cors);
  }

  return { preflight, activate, deactivate };
}

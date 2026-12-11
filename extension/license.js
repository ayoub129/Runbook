import { config } from "./config.js";

// Pro comes from either an activated license (a token signed by the Runbook
// Pack website, checked here with the public key, so it works offline) or the
// early supporter flag set for people who installed before Pro existed.
const licenseKey = "license";
const earlyKey = "earlySupporter";
const decoder = new TextDecoder();

function fromBase64Url(text) {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

let publicKey;
function loadPublicKey() {
  if (!config.licensePublicKey) return Promise.resolve(null);
  publicKey ??= crypto.subtle.importKey(
    "jwk", { ...config.licensePublicKey, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]
  ).catch(() => null);
  return publicKey;
}

export async function readToken(token, instanceId) {
  const key = await loadPublicKey();
  if (!key || typeof token !== "string") return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  try {
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature), new TextEncoder().encode(body)
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(body)));
    return payload?.v === 1 && payload.plan === "pro" && payload.instance === instanceId ? payload : null;
  } catch {
    return null;
  }
}

export async function getPlan() {
  const stored = await chrome.storage.local.get([licenseKey, earlyKey]);
  if (stored[earlyKey] === true) return { pro: true, source: "early" };
  const license = stored[licenseKey];
  if (license && await readToken(license.token, license.instanceId)) return { pro: true, source: "license", license };
  return { pro: false };
}

export function storeConfigured() {
  return Boolean(config.checkoutUrl && config.licensePublicKey && config.apiBase);
}

async function post(path, body) {
  let response;
  try {
    response = await fetch(config.apiBase + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error("Could not reach the license service. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The license service could not complete the request.");
  return data;
}

export async function activateLicense(rawKey) {
  const key = rawKey.trim();
  if (!key) throw new Error("Enter the license key from your purchase email.");
  if (!storeConfigured()) throw new Error("Pro is not available to buy yet.");
  const { token, instanceId } = await post("/api/license/activate", { key, instanceName: "Chrome" });
  if (!await readToken(token, instanceId)) throw new Error("The license service sent an invalid response. Try again later.");
  await chrome.storage.local.set({ [licenseKey]: { key, instanceId, token, activatedAt: Date.now() } });
}

// Frees the activation so the key can be used in another browser.
export async function deactivateLicense() {
  const license = (await chrome.storage.local.get(licenseKey))[licenseKey];
  if (!license) return;
  await post("/api/license/deactivate", { key: license.key, instanceId: license.instanceId });
  await chrome.storage.local.remove(licenseKey);
}

// Called on update: anyone who used the extension before Pro existed keeps it.
export function compareVersions(a, b) {
  const left = String(a).split(".").map(Number);
  const right = String(b).split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export const lastFreeForAllVersion = "0.5.2";
export { earlyKey };

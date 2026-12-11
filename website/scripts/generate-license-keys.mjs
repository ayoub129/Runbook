// Creates the key pair that signs Pro license tokens. Run once:
//   node scripts/generate-license-keys.mjs
// Put LICENSE_SIGNING_KEY in the website's environment (never commit it).
// Paste the public key into extension/config.js as licensePublicKey.
import { generateKeyPairSync } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const privateBase64 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicJwk = publicKey.export({ format: 'jwk' });

console.log('Website environment variable (secret, keep private):\n');
console.log('LICENSE_SIGNING_KEY=' + privateBase64 + '\n');
console.log('extension/config.js licensePublicKey (safe to publish):\n');
console.log(JSON.stringify({ kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y }));

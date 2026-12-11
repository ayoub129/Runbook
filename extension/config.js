// Store settings for Runbook Pack Pro. Fill these in before publishing.
export const config = {
  // Website that hosts /api/license/activate (see website/lib/license.js).
  apiBase: "https://runbook-pack.vercel.app",
  // Creem payment link for the $39 Pro product: Dashboard > Products > Share.
  checkoutUrl: "",
  // Public key from `node scripts/generate-license-keys.mjs` in the website
  // folder, pasted as an object: { kty: "EC", crv: "P-256", x: "...", y: "..." }.
  licensePublicKey: null,
  price: "$39",
  freeGuideLimit: 3,
  // Shown in the footer of free exports.
  websiteUrl: "https://runbook-pack.vercel.app"
};

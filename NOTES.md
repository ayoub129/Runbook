# Runbook Pack: project notes

Last updated: 2026-12-11

## Layout
- `extension/`: the Chrome extension (Manifest V3, no build step). Load it unpacked from `chrome://extensions`.
- `website/`: the Next.js site (landing page, privacy policy, contact form, license API). Deployed on Vercel.
- `demo-server.mjs` + `mock-admin.html`: a local demo portal for testing recordings (`node demo-server.mjs`, then open http://127.0.0.1:8765/).

## Done
- **Smart step titles.** Recorded steps are named after what was clicked, e.g. `Click "Add a user"`.
- **Click markers.** The screenshot is taken when the button is pressed (before the click), and an orange box marks the button. You can hide it per step, and exports draw it into the image.
- **Hide sensitive fields.** Password, email, phone, card and account fields are hidden in screenshots. It's on by default with a switch in the popup. If hiding fails, no screenshot is taken.
- **Backup and restore.** One ZIP holds the whole library. Restore adds guides and never replaces existing ones.
- **Guide name and intro**, plus export formats: HTML ZIP, single HTML file, Markdown ZIP, and PDF (through Chrome's print dialog).
- **Free and Pro plans.**
  - Free: 3 guides, HTML ZIP export only, with a "Made with Runbook Pack" line.
  - Pro: $39 one-time. Unlimited guides, all formats, no footer line.
  - People who used version 0.5.2 or earlier get Pro free as early supporters.
  - Pro is sold through Creem. The website checks license keys at `/api/license/activate` and returns a signed pass that the extension verifies offline.
  - My guides has a "Delete guide" button so free users can make room.
- Website pricing section (Free + $39 Pro) and privacy policy updated. Website tests pass (`npm test`, 19 of 19).

## Next: before publishing
1. **Vercel:** set Project Settings > Root Directory to `website`. The repo now has two folders, so do this before merging or the deploy breaks.
2. **Creem:** create the $39 one-time product with license keys turned on. Also confirm the license API paths `/v1/licenses/activate` and `/deactivate` in Creem's API docs (`website/lib/license.js`).
3. **Signing keys:** run `node scripts/generate-license-keys.mjs` in `website/`. The private half goes in Vercel's environment variables; the public half goes in `extension/config.js`.
4. **Vercel environment variables:** see `website/.env.example` (`CREEM_API_KEY`, `LICENSE_SIGNING_KEY`, `CREEM_CHECKOUT_URL`, and so on). Then redeploy.
5. **`extension/config.js`:** add the Creem payment link and the public key.
6. **Version:** bump the extension to 0.6.0 or higher in `manifest.json`. The early-supporter rule depends on it.
7. **Test in real Chrome:** record the demo flow, then check backup and restore, the exports, and activating a test-mode license key.
8. Update the website's "Extension coming soon" text and add the Chrome Web Store link.

## Next: later features
- Annotations: arrows, text labels and numbered callouts in the screenshot editor.
- Branding on exports: logo, accent color and footer (could be a Team plan).
- Tip and warning callouts, and sections in long guides.
- Optional AI rewriting of step text with the user's own API key.

## Known limits
- Text written on the page (not in form fields) isn't hidden automatically, so use redaction for it. Fields inside embedded frames from other sites aren't covered.
- Very fast clicks can hit Chrome's limit of 2 screenshots per second. That step then shows the next page, without a marker.
- Licenses are checked once and not re-checked, so a refunded key stays active in that browser.

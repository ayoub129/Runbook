// Points the homepage "Buy Pro" button at the Creem payment link from the
// CREEM_CHECKOUT_URL environment variable. Only Creem https links are used, so
// a typo cannot send buyers somewhere else. Without one, the button stays
// disabled and says purchases open soon.
const placeholder = 'href="#pricing" data-checkout-url=""';

export function checkoutUrl(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    const creem = url.hostname === 'creem.io' || url.hostname.endsWith('.creem.io');
    return url.protocol === 'https:' && creem ? url.href : null;
  } catch {
    return null;
  }
}

export function withCheckoutLink(html, value) {
  const url = checkoutUrl(value);
  if (url) return html.replace(placeholder, 'href="' + url.replace(/"/g, '%22') + '" rel="noopener"');
  return html.replace('<a class="button primary" id="buy-pro" ' + placeholder + '>Buy Pro</a>',
    '<button class="button primary" id="buy-pro" type="button" disabled>Purchases open soon</button>');
}

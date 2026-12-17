/**
 * Stripe integration for credit purchases.
 */

const PRODUCTS = {
  single: { name: 'Single Scan', credits: 1, priceId: null }, // set via env
  pack10: { name: '10-Pack', credits: 10, priceId: null },
};

export async function createCheckoutSession(env, email, productKey, origin) {
  const priceMap = {
    single: env.STRIPE_PRICE_SINGLE,
    pack10: env.STRIPE_PRICE_PACK10,
  };

  const priceId = priceMap[productKey];
  if (!priceId) throw new Error('Invalid product');

  const product = PRODUCTS[productKey];

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${btoa(env.STRIPE_SECRET_KEY + ':')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      'mode': 'payment',
      'customer_email': email,
      'line_items[0][price]': priceId,
      'line_items[0][quantity]': '1',
      'success_url': `${origin}/dashboard?payment=success`,
      'cancel_url': `${origin}/dashboard?payment=cancelled`,
      'metadata[email]': email,
      'metadata[credits]': String(product.credits),
      'metadata[product]': productKey,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Stripe error: ${err}`);
  }

  return await res.json();
}

export async function verifyWebhookSignature(env, body, signature) {
  if (!env.STRIPE_WEBHOOK_SECRET) return false;

  const parts = {};
  for (const item of signature.split(',')) {
    const [key, val] = item.split('=');
    parts[key] = val;
  }

  const timestamp = parts['t'];
  const sig = parts['v1'];
  if (!timestamp || !sig) return false;

  // Check timestamp is within 5 minutes
  const age = Math.floor(Date.now() / 1000) - parseInt(timestamp);
  if (Math.abs(age) > 300) return false;

  const payload = `${timestamp}.${body}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expected = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const expectedHex = [...new Uint8Array(expected)].map(b => b.toString(16).padStart(2, '0')).join('');

  return expectedHex === sig;
}

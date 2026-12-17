# Spec 5: Billing

## Goal
Charge customers for 3D scans. Start simple with per-scan pricing, add subscription tiers later.

## Current State
- No billing. All scans are free.
- RunPod costs ~$0.50-2.00 per scan depending on video length and GPU time.
- R2 storage is cheap (~$0.015/GB/month).

## Pricing Model

### Phase 1: Per-Scan Credits (launch)
- **Free tier**: 1 free scan to try the product
- **Pay-per-scan**: $9.99 per scan (covers GPU + margin)
- **10-pack**: $79.99 ($8/scan)
- Credits never expire

### Phase 2: Subscription Tiers (post-launch)
- **Starter**: $29/mo - 5 scans/month, 10 GB storage
- **Pro**: $79/mo - 20 scans/month, 50 GB storage, priority processing
- **Enterprise**: Custom - unlimited scans, API access, SLA

### Payment Flow
1. Customer uploads video
2. If no credits remaining, redirect to checkout
3. Stripe Checkout session for credit purchase
4. On successful payment, add credits to account
5. Deduct 1 credit when scan starts processing
6. If scan fails, refund the credit automatically

## Architecture

### Stripe Integration
- Use **Stripe Checkout** (hosted payment page, no PCI concerns)
- Stripe webhooks notify the Worker of successful payments
- Store credit balance in KV: `credits:{email}` -> `{ balance, purchases: [...] }`

### Worker Flow
```
Upload -> Check credits -> Deduct 1 -> Start RunPod job
                |                           |
                v (no credits)              v (job fails)
          Redirect to Stripe          Refund credit
```

### Webhook Endpoint
- `POST /api/stripe/webhook` receives Stripe events
- Validate webhook signature using Stripe signing secret
- Handle `checkout.session.completed`: add credits to user's KV record
- Handle `charge.refunded`: deduct credits (admin-initiated refunds)

### Credit Tracking in KV
```json
{
  "balance": 8,
  "totalPurchased": 10,
  "totalUsed": 2,
  "transactions": [
    { "type": "purchase", "amount": 10, "stripeSessionId": "cs_xxx", "at": "2024-..." },
    { "type": "debit", "amount": 1, "jobId": "abc-123", "at": "2024-..." },
    { "type": "refund", "amount": 1, "jobId": "abc-123", "reason": "scan_failed", "at": "2024-..." }
  ]
}
```

## Implementation Steps

1. **Set up Stripe account**
   - Create products: "Single Scan", "10-Pack"
   - Create Stripe Checkout price objects
   - Set up webhook endpoint URL
   - Add Stripe secret key and webhook signing secret as Worker secrets

2. **Add credit check to upload flow**
   - Before starting RunPod job, check `credits:{email}` in KV
   - If balance > 0, deduct 1 and proceed
   - If balance == 0 and user has never scanned (free tier), allow 1 free
   - If balance == 0 and free used, return 402 with checkout URL

3. **Add Stripe Checkout endpoint**
   - `POST /api/checkout` creates a Stripe Checkout session
   - `success_url`: `/dashboard?payment=success`
   - `cancel_url`: `/dashboard?payment=cancelled`
   - Include user email as customer metadata

4. **Add Stripe webhook handler**
   - `POST /api/stripe/webhook`
   - Validate signature with `stripe-signature` header
   - On `checkout.session.completed`: parse credits from metadata, add to KV
   - Return 200 immediately (async processing)

5. **Add credit refund on failure**
   - In the RunPod callback (Spec 2) or status polling
   - When job status becomes FAILED, add 1 credit back
   - Record as "refund" transaction

6. **Add billing UI to dashboard**
   - Show credit balance
   - "Buy credits" button -> Stripe Checkout
   - Transaction history

7. **Add credit balance to API**
   - `GET /api/credits` returns current balance and transaction history
   - Include in dashboard data fetch

## Files to Change
- `worker/wrangler.toml` - add Stripe secrets
- `worker/src/index.js` - checkout, webhook, credit check, billing UI
- Stripe dashboard - create products and webhook

## Dependencies
- Spec 1 (Auth) for user identity and email
- Can be stubbed without auth using a simple email input

## Testing
- Sign up, verify 1 free scan available
- Use free scan, verify balance shows 0
- Try uploading again, verify redirect to checkout
- Complete Stripe test payment, verify credits added
- Upload scan that fails, verify credit refunded
- Check transaction history shows all events

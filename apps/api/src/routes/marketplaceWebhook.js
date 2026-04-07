/**
 * Stripe webhook for marketplace wallet top-ups (raw body required).
 * Configure a separate endpoint in Stripe Dashboard: /api/marketplace/webhooks/stripe
 */

const MarketplaceWalletService = require('../services/marketplaceWalletService');

module.exports = function marketplaceStripeWebhook(db, stripe, marketplaceRouter) {
  return (req, res) => {
    const sig = req.headers['stripe-signature'];
    const whSecret =
      process.env.STRIPE_MARKETPLACE_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripe || !whSecret) {
      return res.status(503).json({ error: 'Stripe webhook not configured' });
    }
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, whSecret);
    } catch (err) {
      console.error('Marketplace webhook signature:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    const walletService = new MarketplaceWalletService(db);

    if (event.type === 'payment_intent.succeeded') {
      const pi = event.data.object;
      const meta = pi.metadata || {};
      if (meta.type !== 'marketplace_wallet_topup') {
        return res.json({ received: true, ignored: true });
      }
      const walletAccountId = parseInt(meta.wallet_account_id, 10);
      const amountCents = pi.amount_received != null ? pi.amount_received : pi.amount;
      if (!walletAccountId || !amountCents) {
        console.error('Marketplace PI missing metadata', pi.id);
        return res.status(400).json({ error: 'Invalid payment metadata' });
      }
      const consumerId = parseInt(meta.consumer_id, 10);
      walletService.creditFromTopUp(
        walletAccountId,
        amountCents,
        pi.id,
        { event_id: event.id },
        (err, result) => {
          if (err) {
            console.error('Wallet credit error:', err);
            return res.status(500).json({ error: err.message });
          }
          if (!result.duplicate) {
            // Wallet top-up notification
            if (marketplaceRouter && marketplaceRouter.createNotification) {
              marketplaceRouter.createNotification(
                consumerId, 'wallet_topup', 'Wallet topped up',
                `$${(amountCents / 100).toFixed(2)} has been added to your wallet.`,
                'wallet_account', walletAccountId
              );
            }
            // Referral bonus check
            if (marketplaceRouter && marketplaceRouter.processReferralBonus) {
              marketplaceRouter.processReferralBonus(consumerId, amountCents);
            }
          }
          return res.json({ received: true, duplicate: result.duplicate });
        }
      );
      return;
    }

    res.json({ received: true });
  };
};

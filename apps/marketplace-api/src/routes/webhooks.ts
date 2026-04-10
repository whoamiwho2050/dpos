import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbRun } from '../db/helpers';
import { WalletService } from '../services/walletService';
import { config } from '../config';

export default function webhookRoutes(pool: Pool) {
  const router = Router();
  const walletService = new WalletService(pool);

  // Stripe requires the raw request body for signature verification.
  // This route uses express.raw() applied inline before parsing.
  router.post('/api/webhooks/stripe',
    (req, _res, next) => {
      // If body has already been parsed as Buffer (raw), pass through
      if (Buffer.isBuffer(req.body)) return next();
      // Otherwise collect raw body
      let data = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => { data += chunk; });
      req.on('end', () => {
        (req as any).rawBody = data;
        next();
      });
    },
    async (req: Request, res: Response) => {
      if (!config.stripeSecretKey || !config.stripeWebhookSecret) {
        res.status(500).json({ error: 'Stripe not configured' });
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const stripe = require('stripe')(config.stripeSecretKey);
      const sig = req.headers['stripe-signature'];
      // Use raw body for signature verification; fall back to parsed body
      const rawBody = (req as any).rawBody ?? req.body;
      let event;

      try {
        event = stripe.webhooks.constructEvent(rawBody, sig, config.stripeWebhookSecret);
      } catch (err: any) {
        res.status(400).json({ error: `Webhook error: ${err.message}` });
        return;
      }

      try {
        switch (event.type) {
          case 'payment_intent.succeeded': {
            const pi = event.data.object;
            if (pi.metadata?.type === 'wallet_topup' && pi.metadata?.consumer_id) {
              await walletService.topUp(
                parseInt(pi.metadata.consumer_id, 10),
                pi.amount,
                pi.id
              );
            }
            break;
          }
          case 'customer.subscription.updated':
          case 'customer.subscription.deleted': {
            const sub = event.data.object;
            const status =
              sub.status === 'active' ? 'active' :
              sub.status === 'past_due' ? 'past_due' : 'cancelled';
            await dbRun(pool,
              `UPDATE venue_subscriptions SET status = $1,
               current_period_start = to_timestamp($2), current_period_end = to_timestamp($3)
               WHERE stripe_subscription_id = $4`,
              [status, sub.current_period_start, sub.current_period_end, sub.id]
            );
            break;
          }
        }
        res.json({ received: true });
      } catch (err: any) {
        res.status(500).json({ error: err.message });
      }
    }
  );

  return router;
}

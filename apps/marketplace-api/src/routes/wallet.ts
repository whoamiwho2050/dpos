import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbAll } from '../db/helpers';
import { requireConsumer } from '../middleware/auth';
import { WalletService } from '../services/walletService';
import { config } from '../config';

export default function walletRoutes(pool: Pool) {
  const router = Router();
  const walletService = new WalletService(pool);

  // --- Get balance ---
  router.get('/api/wallet', requireConsumer, async (req: Request, res: Response) => {
    try {
      const balance = await walletService.getBalance(req.consumer!.id);
      res.json(balance);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Transaction history ---
  router.get('/api/wallet/transactions', requireConsumer, async (req: Request, res: Response) => {
    try {
      const { limit = '20', offset = '0' } = req.query;
      const transactions = await dbAll(
        pool,
        `SELECT wt.id, wt.type, wt.amount_cents, wt.reference, wt.note, wt.created_at
         FROM wallet_transactions wt
         JOIN wallet_accounts wa ON wt.wallet_id = wa.id
         WHERE wa.consumer_id = $1
         ORDER BY wt.created_at DESC LIMIT $2 OFFSET $3`,
        [req.consumer!.id, parseInt(limit as string, 10), parseInt(offset as string, 10)]
      );
      res.json({ transactions });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Top up (creates Stripe PaymentIntent) ---
  router.post('/api/wallet/topup', requireConsumer, async (req: Request, res: Response) => {
    const { amount_cents } = req.body;
    if (!amount_cents || amount_cents < 500) {
      return res.status(400).json({ error: 'Minimum top-up is $5.00 (500 cents)' });
    }
    if (amount_cents > 50000) {
      return res.status(400).json({ error: 'Maximum top-up is $500.00' });
    }

    try {
      if (!config.stripeSecretKey) {
        return res.status(500).json({ error: 'Stripe not configured' });
      }
      const stripe = require('stripe')(config.stripeSecretKey);
      const paymentIntent = await stripe.paymentIntents.create({
        amount: amount_cents,
        currency: 'aud',
        metadata: {
          consumer_id: String(req.consumer!.id),
          type: 'wallet_topup',
        },
      });
      res.status(201).json({
        client_secret: paymentIntent.client_secret,
        payment_intent_id: paymentIntent.id,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}

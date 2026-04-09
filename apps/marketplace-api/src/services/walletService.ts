import { Pool } from 'pg';
import { dbGet } from '../db/helpers';

export class WalletService {
  constructor(private pool: Pool) {}

  async getBalance(consumerId: number): Promise<{ balance_cents: number; currency: string }> {
    const wallet = await dbGet(
      this.pool,
      'SELECT balance_cents, currency FROM wallet_accounts WHERE consumer_id = $1',
      [consumerId]
    );
    return wallet || { balance_cents: 0, currency: 'AUD' };
  }

  async topUp(consumerId: number, amountCents: number, stripePaymentId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE wallet_accounts SET balance_cents = balance_cents + $1 WHERE consumer_id = $2',
        [amountCents, consumerId]
      );
      await client.query(
        `INSERT INTO wallet_transactions (wallet_id, type, amount_cents, stripe_payment_id, reference)
         VALUES ((SELECT id FROM wallet_accounts WHERE consumer_id = $1), 'topup', $2, $3, 'wallet_topup')`,
        [consumerId, amountCents, stripePaymentId]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deduct(consumerId: number, amountCents: number, reference: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const wallet = await client.query(
        'SELECT id, balance_cents FROM wallet_accounts WHERE consumer_id = $1 FOR UPDATE',
        [consumerId]
      );
      if (!wallet.rows[0] || wallet.rows[0].balance_cents < amountCents) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(
        'UPDATE wallet_accounts SET balance_cents = balance_cents - $1 WHERE consumer_id = $2',
        [amountCents, consumerId]
      );
      await client.query(
        `INSERT INTO wallet_transactions (wallet_id, type, amount_cents, reference)
         VALUES ($1, 'payment', $2, $3)`,
        [wallet.rows[0].id, -amountCents, reference]
      );
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

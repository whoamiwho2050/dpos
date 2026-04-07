/**
 * Marketplace wallet: append-only ledger with cached balance_cents on wallet_accounts.
 * Seek independent legal review before production for stored-value / AML obligations.
 */

class MarketplaceWalletService {
  constructor(db) {
    this.db = db;
  }

  getOrCreateWallet(consumerId, currency = 'AUD', cb) {
    this.db.get(
      `SELECT * FROM wallet_accounts WHERE consumer_id = ?`,
      [consumerId],
      (err, row) => {
        if (err) return cb(err);
        if (row) return cb(null, row);
        const self = this.db;
        this.db.run(
          `INSERT INTO wallet_accounts (consumer_id, currency, balance_cents) VALUES (?, ?, 0)`,
          [consumerId, currency],
          function (e2) {
            if (e2) return cb(e2);
            const id = this.lastID;
            self.get(`SELECT * FROM wallet_accounts WHERE id = ?`, [id], cb);
          }
        );
      }
    );
  }

  getBalance(consumerId, cb) {
    this.getOrCreateWallet(consumerId, 'AUD', (err, acc) => {
      if (err) return cb(err);
      cb(null, acc.balance_cents, acc);
    });
  }

  /**
   * Credit wallet from Stripe top-up (idempotent by ref_type + ref_id).
   */
  creditFromTopUp(walletAccountId, amountCents, stripePaymentIntentId, meta, cb) {
    const refType = 'stripe_pi';
    const refId = stripePaymentIntentId;
    if (!amountCents || amountCents <= 0) return cb(new Error('Invalid amount'));

    this.db.serialize(() => {
      this.db.run('BEGIN IMMEDIATE TRANSACTION');
      this.db.get(
        `SELECT id FROM wallet_transactions WHERE ref_type = ? AND ref_id = ?`,
        [refType, refId],
        (err, existing) => {
          if (err) {
            this.db.run('ROLLBACK');
            return cb(err);
          }
          if (existing) {
            this.db.run('COMMIT');
            return cb(null, { duplicate: true });
          }
          this.db.get(
            `SELECT balance_cents FROM wallet_accounts WHERE id = ?`,
            [walletAccountId],
            (e2, acc) => {
              if (e2 || !acc) {
                this.db.run('ROLLBACK');
                return cb(e2 || new Error('Wallet not found'));
              }
              const newBal = acc.balance_cents + amountCents;
              this.db.run(
                `UPDATE wallet_accounts SET balance_cents = ? WHERE id = ?`,
                [newBal, walletAccountId],
                (e3) => {
                  if (e3) {
                    this.db.run('ROLLBACK');
                    return cb(e3);
                  }
                  const metaJson = meta ? JSON.stringify(meta) : null;
                  this.db.run(
                    `INSERT INTO wallet_transactions (wallet_account_id, type, amount_cents, balance_after_cents, ref_type, ref_id, meta_json)
                     VALUES (?, 'credit_topup', ?, ?, ?, ?, ?)`,
                    [walletAccountId, amountCents, newBal, refType, refId, metaJson],
                    function (e4) {
                      if (e4) {
                        this.db.run('ROLLBACK');
                        return cb(e4);
                      }
                      this.db.run('COMMIT', (e5) => {
                        if (e5) return cb(e5);
                        cb(null, { balance_after_cents: newBal, duplicate: false });
                      });
                    }.bind(this)
                  );
                }
              );
            }
          );
        }
      );
    });
  }

  /**
   * Debit for confirmed redemption (partial: min(balance, discount_cents)).
   */
  debitForRedemption(walletAccountId, redemptionId, maxDiscountCents, cb) {
    this.db.serialize(() => {
      this.db.run('BEGIN IMMEDIATE TRANSACTION');
      this.db.get(
        `SELECT balance_cents FROM wallet_accounts WHERE id = ?`,
        [walletAccountId],
        (err, acc) => {
          if (err || !acc) {
            this.db.run('ROLLBACK');
            return cb(err || new Error('Wallet not found'));
          }
          const debit = Math.min(acc.balance_cents, Math.max(0, maxDiscountCents));
          if (debit === 0) {
            this.db.run('COMMIT');
            return cb(null, { wallet_debit_cents: 0, balance_after_cents: acc.balance_cents });
          }
          const newBal = acc.balance_cents - debit;
          const refId = String(redemptionId);
          this.db.get(
            `SELECT id FROM wallet_transactions WHERE ref_type = ? AND ref_id = ?`,
            ['redemption', refId],
            (e2, ex) => {
              if (e2) {
                this.db.run('ROLLBACK');
                return cb(e2);
              }
              if (ex) {
                this.db.run('ROLLBACK');
                return cb(new Error('Redemption already settled'));
              }
              this.db.run(
                `UPDATE wallet_accounts SET balance_cents = ? WHERE id = ?`,
                [newBal, walletAccountId],
                (e3) => {
                  if (e3) {
                    this.db.run('ROLLBACK');
                    return cb(e3);
                  }
                  this.db.run(
                    `INSERT INTO wallet_transactions (wallet_account_id, type, amount_cents, balance_after_cents, ref_type, ref_id, meta_json)
                     VALUES (?, 'debit_redemption', ?, ?, 'redemption', ?, NULL)`,
                    [walletAccountId, -debit, newBal, refId],
                    (e4) => {
                      if (e4) {
                        this.db.run('ROLLBACK');
                        return cb(e4);
                      }
                      this.db.run('COMMIT', (e5) => {
                        if (e5) return cb(e5);
                        cb(null, { wallet_debit_cents: debit, balance_after_cents: newBal });
                      });
                    }
                  );
                }
              );
            }
          );
        }
      );
    });
  }

  /**
   * Generic credit (e.g. referral bonuses). Not idempotent — caller must guard duplicates.
   */
  creditWallet(walletAccountId, amountCents, refType, refId, cb) {
    if (!amountCents || amountCents <= 0) return cb && cb(new Error('Invalid amount'));
    this.db.serialize(() => {
      this.db.run('BEGIN IMMEDIATE TRANSACTION');
      this.db.get(`SELECT balance_cents FROM wallet_accounts WHERE id = ?`, [walletAccountId], (err, acc) => {
        if (err || !acc) { this.db.run('ROLLBACK'); return cb && cb(err || new Error('Wallet not found')); }
        const newBal = acc.balance_cents + amountCents;
        this.db.run(`UPDATE wallet_accounts SET balance_cents = ? WHERE id = ?`, [newBal, walletAccountId], (e2) => {
          if (e2) { this.db.run('ROLLBACK'); return cb && cb(e2); }
          this.db.run(
            `INSERT INTO wallet_transactions (wallet_account_id, type, amount_cents, balance_after_cents, ref_type, ref_id)
             VALUES (?, 'credit_bonus', ?, ?, ?, ?)`,
            [walletAccountId, amountCents, newBal, refType || null, refId ? String(refId) : null],
            (e3) => {
              if (e3) { this.db.run('ROLLBACK'); return cb && cb(e3); }
              this.db.run('COMMIT', (e4) => { cb && cb(e4 || null, { balance_after_cents: newBal }); });
            }
          );
        });
      });
    });
  }

  listTransactions(walletAccountId, limit, cb) {
    this.db.all(
      `SELECT * FROM wallet_transactions WHERE wallet_account_id = ? ORDER BY id DESC LIMIT ?`,
      [walletAccountId, limit || 50],
      cb
    );
  }
}

module.exports = MarketplaceWalletService;

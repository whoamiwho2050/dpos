/**
 * Subscription Management API Routes
 * Create, update, cancel subscriptions, webhook handlers
 */

const express = require('express');
const router = express.Router();
const StripeService = require('../services/stripeService');

module.exports = (db, authenticateToken) => {
  const stripeService = new StripeService(db);

  // Create subscription
  router.post('/api/saas/subscriptions', authenticateToken, async (req, res) => {
    const { tenant_id, plan, payment_method_id } = req.body;
    const userId = req.user.id;

    if (!tenant_id || !plan) {
      return res.status(400).json({ error: 'tenant_id and plan are required' });
    }

    // Check if user is tenant owner or SaaS admin
    db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ? AND is_owner = 1`, [userId, tenant_id], async (err, tenantUser) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      if (req.user.role !== 'admin' && !tenantUser) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Get tenant
      db.get(`SELECT * FROM tenants WHERE id = ?`, [tenant_id], async (err, tenant) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!tenant) {
          return res.status(404).json({ error: 'Tenant not found' });
        }

        try {
          // Create or get Stripe customer
          let customerId = tenant.stripe_customer_id;
          if (!customerId) {
            const customer = await stripeService.createCustomer(tenant_id, tenant.email || `tenant${tenant_id}@example.com`, tenant.name);
            customerId = customer.id;
            
            // Update tenant with customer ID
            db.run(`UPDATE tenants SET stripe_customer_id = ? WHERE id = ?`, [customerId, tenant_id]);
          }

          // Create subscription
          const subscription = await stripeService.createSubscription(tenant_id, customerId, plan);

          // Save subscription to database
          const periodStart = new Date(subscription.current_period_start * 1000).toISOString();
          const periodEnd = new Date(subscription.current_period_end * 1000).toISOString();

          db.run(`INSERT INTO subscriptions (tenant_id, plan, status, current_period_start, current_period_end, stripe_subscription_id, stripe_customer_id, amount, currency)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [tenant_id, plan, subscription.status, periodStart, periodEnd, subscription.id, customerId, subscription.items.data[0].price.unit_amount / 100, subscription.items.data[0].price.currency],
            function(err) {
              if (err) {
                return res.status(500).json({ error: err.message });
              }

              // Update tenant
              db.run(`UPDATE tenants SET plan = ?, subscription_status = 'active', subscription_ends_at = ?, stripe_customer_id = ? WHERE id = ?`,
                [plan, periodEnd, customerId, tenant_id],
                (err) => {
                  if (err) {
                    return res.status(500).json({ error: err.message });
                  }

                  res.status(201).json({
                    message: 'Subscription created successfully',
                    subscription_id: this.lastID,
                    stripe_subscription_id: subscription.id,
                    client_secret: subscription.latest_invoice?.payment_intent?.client_secret
                  });
                }
              );
            }
          );
        } catch (error) {
          console.error('Error creating subscription:', error);
          res.status(500).json({ error: error.message });
        }
      });
    });
  });

  // Get subscription
  router.get('/api/saas/subscriptions/:id', authenticateToken, (req, res) => {
    const subscriptionId = req.params.id;
    const userId = req.user.id;

    db.get(`SELECT s.*, t.name as tenant_name FROM subscriptions s 
            INNER JOIN tenants t ON s.tenant_id = t.id 
            WHERE s.id = ?`, [subscriptionId], (err, subscription) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!subscription) {
        return res.status(404).json({ error: 'Subscription not found' });
      }

      // Check access
      db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ?`, [userId, subscription.tenant_id], (err, tenantUser) => {
        if (req.user.role !== 'admin' && !tenantUser) {
          return res.status(403).json({ error: 'Access denied' });
        }

        res.json(subscription);
      });
    });
  });

  // Update subscription (upgrade/downgrade)
  router.put('/api/saas/subscriptions/:id', authenticateToken, async (req, res) => {
    const subscriptionId = req.params.id;
    const { plan } = req.body;
    const userId = req.user.id;

    if (!plan) {
      return res.status(400).json({ error: 'plan is required' });
    }

    db.get(`SELECT s.* FROM subscriptions s WHERE s.id = ?`, [subscriptionId], async (err, subscription) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!subscription) {
        return res.status(404).json({ error: 'Subscription not found' });
      }

      // Check access
      db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ? AND is_owner = 1`, [userId, subscription.tenant_id], async (err, tenantUser) => {
        if (req.user.role !== 'admin' && !tenantUser) {
          return res.status(403).json({ error: 'Access denied' });
        }

        try {
          // Update subscription in Stripe
          const updated = await stripeService.updateSubscription(subscription.stripe_subscription_id, plan);

          // Update in database
          const periodStart = new Date(updated.current_period_start * 1000).toISOString();
          const periodEnd = new Date(updated.current_period_end * 1000).toISOString();

          db.run(`UPDATE subscriptions SET plan = ?, current_period_start = ?, current_period_end = ?, amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [plan, periodStart, periodEnd, updated.items.data[0].price.unit_amount / 100, subscriptionId],
            (err) => {
              if (err) {
                return res.status(500).json({ error: err.message });
              }

              // Update tenant
              db.run(`UPDATE tenants SET plan = ?, subscription_ends_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [plan, periodEnd, subscription.tenant_id],
                (err) => {
                  if (err) {
                    return res.status(500).json({ error: err.message });
                  }

                  res.json({ message: 'Subscription updated successfully' });
                }
              );
            }
          );
        } catch (error) {
          console.error('Error updating subscription:', error);
          res.status(500).json({ error: error.message });
        }
      });
    });
  });

  // Cancel subscription
  router.post('/api/saas/subscriptions/:id/cancel', authenticateToken, async (req, res) => {
    const subscriptionId = req.params.id;
    const { immediately = false } = req.body;
    const userId = req.user.id;

    db.get(`SELECT s.* FROM subscriptions s WHERE s.id = ?`, [subscriptionId], async (err, subscription) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!subscription) {
        return res.status(404).json({ error: 'Subscription not found' });
      }

      // Check access
      db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ? AND is_owner = 1`, [userId, subscription.tenant_id], async (err, tenantUser) => {
        if (req.user.role !== 'admin' && !tenantUser) {
          return res.status(403).json({ error: 'Access denied' });
        }

        try {
          await stripeService.cancelSubscription(subscription.stripe_subscription_id, immediately);

          const newStatus = immediately ? 'cancelled' : 'cancelling';
          db.run(`UPDATE subscriptions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [newStatus, subscriptionId],
            (err) => {
              if (err) {
                return res.status(500).json({ error: err.message });
              }

              if (immediately) {
                db.run(`UPDATE tenants SET subscription_status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                  [subscription.tenant_id],
                  (err) => {
                    if (err) {
                      return res.status(500).json({ error: err.message });
                    }
                  }
                );
              }

              res.json({ message: `Subscription ${immediately ? 'cancelled' : 'scheduled for cancellation'} successfully` });
            }
          );
        } catch (error) {
          console.error('Error canceling subscription:', error);
          res.status(500).json({ error: error.message });
        }
      });
    });
  });

  // Stripe webhook endpoint
  router.post('/api/saas/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
      return res.status(500).json({ error: 'Webhook secret not configured' });
    }

    let event;
    try {
      const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      return res.status(400).json({ error: `Webhook Error: ${err.message}` });
    }

    try {
      await stripeService.handleWebhook(event);
      res.json({ received: true });
    } catch (error) {
      console.error('Error handling webhook:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // Get customer portal URL
  router.post('/api/saas/billing/portal', authenticateToken, async (req, res) => {
    const { tenant_id, return_url } = req.body;
    const userId = req.user.id;

    if (!tenant_id || !return_url) {
      return res.status(400).json({ error: 'tenant_id and return_url are required' });
    }

    // Check access
    db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ? AND is_owner = 1`, [userId, tenant_id], async (err, tenantUser) => {
      if (req.user.role !== 'admin' && !tenantUser) {
        return res.status(403).json({ error: 'Access denied' });
      }

      db.get(`SELECT stripe_customer_id FROM tenants WHERE id = ?`, [tenant_id], async (err, tenant) => {
        if (err || !tenant || !tenant.stripe_customer_id) {
          return res.status(404).json({ error: 'Customer not found or not set up' });
        }

        try {
          const portalUrl = await stripeService.createPortalSession(tenant.stripe_customer_id, return_url);
          res.json({ url: portalUrl });
        } catch (error) {
          console.error('Error creating portal session:', error);
          res.status(500).json({ error: error.message });
        }
      });
    });
  });

  return router;
};

/**
 * Stripe Service
 * Handles Stripe customer creation, subscriptions, and webhooks
 */

let stripe;
try {
  const stripeModule = require('stripe');
  if (process.env.STRIPE_SECRET_KEY) {
    stripe = stripeModule(process.env.STRIPE_SECRET_KEY);
  } else {
    console.warn('STRIPE_SECRET_KEY not set. Stripe features will be disabled.');
    stripe = null;
  }
} catch (err) {
  console.warn('Stripe package not installed. Stripe features will be disabled.');
  stripe = null;
}

class StripeService {
  constructor(db) {
    this.db = db;
  }

  _checkStripe() {
    if (!stripe) {
      throw new Error('Stripe is not configured. Please install stripe package and set STRIPE_SECRET_KEY.');
    }
  }

  /**
   * Create Stripe customer for tenant
   */
  async createCustomer(tenantId, email, name) {
    this._checkStripe();
    try {
      const customer = await stripe.customers.create({
        email,
        name,
        metadata: {
          tenant_id: tenantId.toString()
        }
      });

      return customer;
    } catch (error) {
      console.error('Error creating Stripe customer:', error);
      throw error;
    }
  }

  /**
   * Create subscription for tenant
   */
  async createSubscription(tenantId, customerId, plan, priceId) {
    this._checkStripe();
    try {
      // Map plan to Stripe price ID (should be configured in env or database)
      const priceIds = {
        basic: process.env.STRIPE_PRICE_BASIC || 'price_basic',
        pro: process.env.STRIPE_PRICE_PRO || 'price_pro',
        enterprise: process.env.STRIPE_PRICE_ENTERPRISE || 'price_enterprise'
      };

      const priceIdToUse = priceId || priceIds[plan];
      if (!priceIdToUse) {
        throw new Error(`No price ID configured for plan: ${plan}`);
      }

      const subscription = await stripe.subscriptions.create({
        customer: customerId,
        items: [{ price: priceIdToUse }],
        metadata: {
          tenant_id: tenantId.toString(),
          plan: plan
        },
        payment_behavior: 'default_incomplete',
        payment_settings: { save_default_payment_method: 'on_subscription' },
        expand: ['latest_invoice.payment_intent']
      });

      return subscription;
    } catch (error) {
      console.error('Error creating Stripe subscription:', error);
      throw error;
    }
  }

  /**
   * Update subscription
   */
  async updateSubscription(subscriptionId, newPlan, newPriceId) {
    this._checkStripe();
    try {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      
      const priceIds = {
        basic: process.env.STRIPE_PRICE_BASIC || 'price_basic',
        pro: process.env.STRIPE_PRICE_PRO || 'price_pro',
        enterprise: process.env.STRIPE_PRICE_ENTERPRISE || 'price_enterprise'
      };

      const priceIdToUse = newPriceId || priceIds[newPlan];
      if (!priceIdToUse) {
        throw new Error(`No price ID configured for plan: ${newPlan}`);
      }

      const updated = await stripe.subscriptions.update(subscriptionId, {
        items: [{
          id: subscription.items.data[0].id,
          price: priceIdToUse
        }],
        metadata: {
          ...subscription.metadata,
          plan: newPlan
        },
        proration_behavior: 'create_prorations'
      });

      return updated;
    } catch (error) {
      console.error('Error updating Stripe subscription:', error);
      throw error;
    }
  }

  /**
   * Cancel subscription
   */
  async cancelSubscription(subscriptionId, immediately = false) {
    this._checkStripe();
    try {
      if (immediately) {
        return await stripe.subscriptions.cancel(subscriptionId);
      } else {
        // Cancel at period end
        return await stripe.subscriptions.update(subscriptionId, {
          cancel_at_period_end: true
        });
      }
    } catch (error) {
      console.error('Error canceling Stripe subscription:', error);
      throw error;
    }
  }

  /**
   * Handle webhook events
   */
  async handleWebhook(event) {
    this._checkStripe();
    try {
      switch (event.type) {
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
          await this.handleSubscriptionUpdate(event.data.object);
          break;
        
        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(event.data.object);
          break;
        
        case 'invoice.payment_succeeded':
          await this.handlePaymentSucceeded(event.data.object);
          break;
        
        case 'invoice.payment_failed':
          await this.handlePaymentFailed(event.data.object);
          break;
        
        default:
          console.log(`Unhandled webhook event type: ${event.type}`);
      }
    } catch (error) {
      console.error('Error handling webhook:', error);
      throw error;
    }
  }

  /**
   * Handle subscription update
   */
  async handleSubscriptionUpdate(subscription) {
    const tenantId = subscription.metadata?.tenant_id;
    if (!tenantId) {
      console.error('No tenant_id in subscription metadata');
      return;
    }

    const plan = subscription.metadata?.plan || 'basic';
    const status = subscription.status === 'active' ? 'active' : 
                   subscription.status === 'trialing' ? 'trial' :
                   subscription.status === 'past_due' ? 'past_due' :
                   subscription.status === 'canceled' ? 'cancelled' : 'suspended';

    return new Promise((resolve, reject) => {
      // Update subscription record
      this.db.run(`UPDATE subscriptions 
                   SET status = ?, 
                       current_period_start = ?, 
                       current_period_end = ?,
                       updated_at = CURRENT_TIMESTAMP
                   WHERE stripe_subscription_id = ?`,
        [
          status,
          new Date(subscription.current_period_start * 1000).toISOString(),
          new Date(subscription.current_period_end * 1000).toISOString(),
          subscription.id
        ],
        (err) => {
          if (err) {
            console.error('Error updating subscription:', err);
            return reject(err);
          }

          // Update tenant plan and status
          this.db.run(`UPDATE tenants 
                       SET plan = ?, 
                           subscription_status = ?,
                           subscription_ends_at = ?,
                           updated_at = CURRENT_TIMESTAMP
                       WHERE id = ?`,
            [
              plan,
              status,
              new Date(subscription.current_period_end * 1000).toISOString(),
              tenantId
            ],
            (err) => {
              if (err) {
                console.error('Error updating tenant:', err);
                return reject(err);
              }
              resolve();
            }
          );
        }
      );
    });
  }

  /**
   * Handle subscription deleted
   */
  async handleSubscriptionDeleted(subscription) {
    const tenantId = subscription.metadata?.tenant_id;
    if (!tenantId) return;

    return new Promise((resolve, reject) => {
      this.db.run(`UPDATE subscriptions SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE stripe_subscription_id = ?`,
        [subscription.id],
        (err) => {
          if (err) {
            return reject(err);
          }

          this.db.run(`UPDATE tenants SET subscription_status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [tenantId],
            (err) => {
              if (err) return reject(err);
              resolve();
            }
          );
        }
      );
    });
  }

  /**
   * Handle payment succeeded
   */
  async handlePaymentSucceeded(invoice) {
    const subscriptionId = invoice.subscription;
    if (!subscriptionId) return;

    // Get subscription to find tenant
    return new Promise((resolve, reject) => {
      this.db.get(`SELECT tenant_id FROM subscriptions WHERE stripe_subscription_id = ?`, [subscriptionId], (err, sub) => {
        if (err || !sub) {
          return reject(err || new Error('Subscription not found'));
        }

        // Update subscription status to active
        this.db.run(`UPDATE subscriptions SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE stripe_subscription_id = ?`,
          [subscriptionId],
          (err) => {
            if (err) return reject(err);
            
            // Update tenant status
            this.db.run(`UPDATE tenants SET subscription_status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [sub.tenant_id],
              (err) => {
                if (err) return reject(err);
                resolve();
              }
            );
          }
        );
      });
    });
  }

  /**
   * Handle payment failed
   */
  async handlePaymentFailed(invoice) {
    const subscriptionId = invoice.subscription;
    if (!subscriptionId) return;

    return new Promise((resolve, reject) => {
      this.db.get(`SELECT tenant_id FROM subscriptions WHERE stripe_subscription_id = ?`, [subscriptionId], (err, sub) => {
        if (err || !sub) {
          return reject(err || new Error('Subscription not found'));
        }

        this.db.run(`UPDATE subscriptions SET status = 'past_due', updated_at = CURRENT_TIMESTAMP WHERE stripe_subscription_id = ?`,
          [subscriptionId],
          (err) => {
            if (err) return reject(err);
            
            this.db.run(`UPDATE tenants SET subscription_status = 'past_due', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [sub.tenant_id],
              (err) => {
                if (err) return reject(err);
                resolve();
              }
            );
          }
        );
      });
    });
  }

  /**
   * Get customer portal session URL
   */
  async createPortalSession(customerId, returnUrl) {
    this._checkStripe();
    try {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl
      });

      return session.url;
    } catch (error) {
      console.error('Error creating portal session:', error);
      throw error;
    }
  }
}

module.exports = StripeService;

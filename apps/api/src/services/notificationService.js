/**
 * Notification Service
 * Handles email and SMS sending via configurable providers.
 * Uses Nodemailer for email; SMS is a placeholder for Twilio/etc integration.
 */

let nodemailer;
try {
  nodemailer = require('nodemailer');
} catch (e) {
  console.warn('nodemailer not installed - email notifications disabled');
}

class NotificationService {
  constructor(db) {
    this.db = db;
    this.transporter = null;
    this._loadSettings();
  }

  _loadSettings() {
    if (!this.db) return;
    this.db.all(`SELECT key, value FROM restaurant_settings WHERE key LIKE 'smtp_%' OR key LIKE 'notification_%'`, (err, rows) => {
      if (err || !rows) return;
      this.settings = {};
      rows.forEach(r => { this.settings[r.key] = r.value; });
      this._setupTransporter();
    });
  }

  _setupTransporter() {
    if (!nodemailer || !this.settings?.smtp_host) return;
    try {
      this.transporter = nodemailer.createTransport({
        host: this.settings.smtp_host,
        port: parseInt(this.settings.smtp_port || '587'),
        secure: this.settings.smtp_secure === 'true',
        auth: {
          user: this.settings.smtp_user,
          pass: this.settings.smtp_pass,
        },
      });
    } catch (e) {
      console.warn('Failed to setup email transporter:', e.message);
    }
  }

  async sendEmail(to, subject, html) {
    if (!this.transporter) {
      console.log(`[Email] Would send to ${to}: ${subject}`);
      return { success: false, reason: 'SMTP not configured' };
    }

    try {
      const result = await this.transporter.sendMail({
        from: this.settings.smtp_from || this.settings.smtp_user,
        to,
        subject,
        html,
      });
      return { success: true, messageId: result.messageId };
    } catch (err) {
      console.error('Email send failed:', err.message);
      return { success: false, reason: err.message };
    }
  }

  async sendSMS(to, message) {
    // Placeholder for Twilio/SMS integration
    console.log(`[SMS] Would send to ${to}: ${message}`);
    return { success: false, reason: 'SMS provider not configured' };
  }

  async notifyOrderPlaced(order, items = []) {
    if (this.settings?.notification_order_confirm !== 'true') return;
    if (!order.customer_email && !order.customer_phone) return;

    const itemsList = items.map(item => 
      `<li>${item.quantity}x ${item.menu_item_name || item.name} - $${(parseFloat(item.price || 0) * item.quantity).toFixed(2)}</li>`
    ).join('');

    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Thank you for your order!</h2>
        <p><strong>Order Number:</strong> ${order.order_number}</p>
        <p><strong>Order Type:</strong> ${order.order_type || 'Takeaway'}</p>
        <h3>Order Items:</h3>
        <ul>${itemsList}</ul>
        <p><strong>Total:</strong> $${parseFloat(order.total_amount || 0).toFixed(2)}</p>
        <p><strong>Estimated ready time:</strong> ${order.order_type === 'delivery' ? '45 minutes' : '20 minutes'}</p>
        <p>Track your order: <a href="${process.env.FRONTEND_URL || 'http://localhost:4000'}/order/track/${order.order_number}">View Status</a></p>
      </div>
    `;

    if (order.customer_email) {
      await this.sendEmail(
        order.customer_email,
        `Order Confirmation - ${order.order_number}`,
        emailHtml
      );
    }

    if (order.customer_phone) {
      await this.sendSMS(
        order.customer_phone,
        `Order ${order.order_number} confirmed! Total: $${parseFloat(order.total_amount || 0).toFixed(2)}. Track: ${process.env.FRONTEND_URL || 'http://localhost:4000'}/order/track/${order.order_number}`
      );
    }
  }

  async notifyOrderStatusChange(order, oldStatus, newStatus, items = []) {
    if (this.settings?.notification_order_status !== 'true') return;
    if (!order.customer_email && !order.customer_phone) return;

    const statusMessages = {
      preparing: 'Your order is now being prepared!',
      ready: 'Your order is ready for pickup!',
      completed: 'Thank you! Your order has been completed.',
      cancelled: 'Your order has been cancelled. Please contact us if you have questions.'
    };

    const message = statusMessages[newStatus] || `Your order status has changed to ${newStatus}`;
    const itemsList = items.map(item => 
      `<li>${item.quantity}x ${item.menu_item_name || item.name}</li>`
    ).join('');

    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Order Update</h2>
        <p><strong>Order Number:</strong> ${order.order_number}</p>
        <p><strong>Status:</strong> ${newStatus.charAt(0).toUpperCase() + newStatus.slice(1)}</p>
        <p>${message}</p>
        ${itemsList ? `<h3>Order Items:</h3><ul>${itemsList}</ul>` : ''}
        <p>Track your order: <a href="${process.env.FRONTEND_URL || 'http://localhost:4000'}/order/track/${order.order_number}">View Status</a></p>
      </div>
    `;

    if (order.customer_email) {
      await this.sendEmail(
        order.customer_email,
        `Order ${order.order_number} - Status Update`,
        emailHtml
      );
    }

    if (order.customer_phone) {
      await this.sendSMS(
        order.customer_phone,
        `Order ${order.order_number}: ${message} Track: ${process.env.FRONTEND_URL || 'http://localhost:4000'}/order/track/${order.order_number}`
      );
    }
  }

  async notifyLowStock(item) {
    if (this.settings?.notification_low_stock !== 'true') return;
    const managerEmail = this.settings?.notification_manager_email;
    if (!managerEmail) return;

    await this.sendEmail(
      managerEmail,
      `Low Stock Alert: ${item.name}`,
      `<h2>Low Stock Alert</h2>
       <p><strong>${item.name}</strong> is running low.</p>
       <p>Current quantity: ${item.quantity} ${item.unit}</p>
       <p>Reorder level: ${item.reorder_level}</p>`
    );
  }

  reloadSettings() {
    this._loadSettings();
  }
}

module.exports = NotificationService;

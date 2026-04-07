/**
 * Purchase Order Email & PDF Service
 *
 * Generates professional supplier-facing order emails with PDF attachments.
 * Supports custom per-supplier templates and multiple delivery methods.
 */

const { dbAll, dbGet, dbRun } = require('./bomService');

// ─── TEMPLATE ENGINE ────────────────────────────────────────────────────

/**
 * Simple {{variable}} template renderer.
 */
function renderTemplate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return vars[key] !== undefined ? vars[key] : match;
  });
}

/**
 * Build an HTML table of PO line items.
 */
function buildItemsTableHTML(items) {
  const rows = items.map(item => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-size:14px">${item.name || item.stock_name}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:center;font-size:14px">${item.quantity_ordered} ${item.unit || ''}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-size:14px">$${(item.unit_price || 0).toFixed(2)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-size:14px;font-weight:600">$${((item.quantity_ordered || 0) * (item.unit_price || 0)).toFixed(2)}</td>
      ${item.notes ? `<td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#6b7280">${item.notes}</td>` : '<td></td>'}
    </tr>
  `).join('');

  return `
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <thead>
        <tr style="background:#f3f4f6">
          <th style="padding:8px 12px;text-align:left;font-size:12px;text-transform:uppercase;color:#6b7280;font-weight:600">Item</th>
          <th style="padding:8px 12px;text-align:center;font-size:12px;text-transform:uppercase;color:#6b7280;font-weight:600">Qty</th>
          <th style="padding:8px 12px;text-align:right;font-size:12px;text-transform:uppercase;color:#6b7280;font-weight:600">Unit Price</th>
          <th style="padding:8px 12px;text-align:right;font-size:12px;text-transform:uppercase;color:#6b7280;font-weight:600">Total</th>
          <th style="padding:8px 12px;font-size:12px;text-transform:uppercase;color:#6b7280;font-weight:600">Notes</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

/**
 * Build a plain text items list (for WhatsApp / clipboard).
 */
function buildItemsTableText(items) {
  return items.map(item =>
    `  ${item.quantity_ordered} x ${item.name || item.stock_name} (${item.unit || ''}) @ $${(item.unit_price || 0).toFixed(2)}${item.notes ? ' — ' + item.notes : ''}`
  ).join('\n');
}

// ─── DEFAULT EMAIL TEMPLATE ─────────────────────────────────────────────

function getDefaultTemplate() {
  // Using array join to avoid backtick template interpolation of ${{var}}
  return [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8"></head>',
    '<body style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;max-width:640px;margin:0 auto;padding:20px;color:#1f2937">',
    '<div style="background:linear-gradient(135deg,#667eea,#764ba2);padding:24px 32px;border-radius:12px 12px 0 0">',
    '<h1 style="margin:0;color:white;font-size:20px">Purchase Order</h1>',
    '<p style="margin:4px 0 0;color:rgba(255,255,255,0.8);font-size:14px">{{restaurant_name}}</p>',
    '</div>',
    '<div style="border:1px solid #e5e7eb;border-top:none;padding:24px 32px;border-radius:0 0 12px 12px">',
    '<p style="font-size:14px;color:#374151">Dear {{contact_name}},</p>',
    '<p style="font-size:14px;color:#374151">Please find our purchase order below for delivery on <strong>{{delivery_date}}</strong>.</p>',
    '<div style="background:#f9fafb;border-radius:8px;padding:16px;margin:16px 0">',
    '<table style="width:100%;font-size:13px;color:#374151">',
    '<tr><td style="padding:2px 0"><strong>PO Number:</strong></td><td>{{po_number}}</td></tr>',
    '<tr><td style="padding:2px 0"><strong>Order Date:</strong></td><td>{{order_date}}</td></tr>',
    '<tr><td style="padding:2px 0"><strong>Delivery Date:</strong></td><td>{{delivery_date}}</td></tr>',
    '<tr><td style="padding:2px 0"><strong>Account:</strong></td><td>{{account_number}}</td></tr>',
    '</table></div>',
    '{{items_table}}',
    '<div style="text-align:right;margin-top:8px">',
    '<p style="font-size:18px;font-weight:700;color:#1f2937">Total: ${{total}}</p>',
    '</div>',
    '{{#if notes}}',
    '<div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:12px;margin:16px 0">',
    '<p style="margin:0;font-size:13px;color:#92400e"><strong>Notes:</strong> {{notes}}</p>',
    '</div>{{/if}}',
    '{{#if standing_notes}}',
    '<div style="margin-top:12px;padding-top:12px;border-top:1px solid #e5e7eb">',
    '<p style="font-size:12px;color:#6b7280;margin:0">{{standing_notes}}</p>',
    '</div>{{/if}}',
    '<p style="font-size:14px;color:#374151;margin-top:24px">Thank you,<br>',
    '<strong>{{restaurant_name}}</strong><br>{{restaurant_phone}}</p>',
    '</div></body></html>',
  ].join('\n');
}

// ─── RENDER FUNCTIONS ───────────────────────────────────────────────────

/**
 * Render a complete PO email (HTML).
 */
async function renderPOEmail(db, poId, tenantId) {
  const po = await dbGet(db, `
    SELECT po.*, s.name as supplier_name, s.contact_person, s.email as supplier_email,
           s.order_email, s.email_template as supplier_template, s.account_number,
           s.notes_for_orders as standing_notes
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    WHERE po.id = ? AND po.tenant_id = ?
  `, [poId, tenantId]);
  if (!po) throw new Error('PO not found');

  const items = await dbAll(db, `
    SELECT poi.*, COALESCE(ki.name, st.name) as name, COALESCE(ki.unit, st.unit) as unit
    FROM purchase_order_items poi
    LEFT JOIN kitchen_items ki ON ki.id = poi.kitchen_item_id
    LEFT JOIN stock st ON st.id = poi.stock_id
    WHERE poi.po_id = ?
  `, [poId]);

  // Get restaurant settings
  const getSet = async (key) => {
    const row = await dbGet(db, `SELECT value FROM restaurant_settings WHERE key = ? AND (tenant_id = ? OR tenant_id IS NULL)`, [key, tenantId]);
    return row?.value || '';
  };

  const restaurantName = await getSet('restaurant_name');
  const restaurantPhone = await getSet('restaurant_phone');

  const template = po.supplier_template || getDefaultTemplate();
  const itemsHTML = buildItemsTableHTML(items);
  const total = items.reduce((s, i) => s + (i.quantity_ordered || 0) * (i.unit_price || 0), 0);

  const vars = {
    restaurant_name: restaurantName,
    restaurant_phone: restaurantPhone,
    po_number: po.po_number || `PO-${po.id}`,
    supplier_name: po.supplier_name,
    contact_name: po.contact_person || po.supplier_name,
    order_date: new Date(po.created_at).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' }),
    delivery_date: po.delivery_date || po.expected_delivery || 'TBC',
    items_table: itemsHTML,
    total: total.toFixed(2),
    notes: po.notes || '',
    standing_notes: po.standing_notes || '',
    account_number: po.account_number || '',
  };

  // Handle simple {{#if}} blocks
  let html = renderTemplate(template, vars);
  html = html.replace(/\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (match, key, content) => {
    return vars[key] ? content : '';
  });

  const toEmail = po.order_email || po.supplier_email;
  const subject = `Purchase Order ${vars.po_number} — ${restaurantName}`;

  return { html, subject, toEmail, fromName: restaurantName, po, items, total };
}

/**
 * Render PO as plain text (for WhatsApp/clipboard).
 */
async function renderPOPlainText(db, poId, tenantId) {
  const po = await dbGet(db, `
    SELECT po.*, s.name as supplier_name, s.contact_person
    FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id
    WHERE po.id = ? AND po.tenant_id = ?
  `, [poId, tenantId]);
  if (!po) throw new Error('PO not found');

  const items = await dbAll(db, `
    SELECT poi.*, COALESCE(ki.name, st.name) as name, COALESCE(ki.unit, st.unit) as unit
    FROM purchase_order_items poi
    LEFT JOIN kitchen_items ki ON ki.id = poi.kitchen_item_id
    LEFT JOIN stock st ON st.id = poi.stock_id
    WHERE poi.po_id = ?
  `, [poId]);

  const getSet = async (key) => {
    const row = await dbGet(db, `SELECT value FROM restaurant_settings WHERE key = ? AND (tenant_id = ? OR tenant_id IS NULL)`, [key, tenantId]);
    return row?.value || '';
  };
  const restaurantName = await getSet('restaurant_name');

  const total = items.reduce((s, i) => s + (i.quantity_ordered || 0) * (i.unit_price || 0), 0);

  let text = `ORDER from ${restaurantName}\n`;
  text += `PO: ${po.po_number || 'PO-' + po.id}\n`;
  text += `Delivery: ${po.delivery_date || po.expected_delivery || 'TBC'}\n`;
  text += `─────────────────────\n`;
  text += buildItemsTableText(items) + '\n';
  text += `─────────────────────\n`;
  text += `Total: $${total.toFixed(2)}\n`;
  if (po.notes) text += `\nNotes: ${po.notes}\n`;
  text += `\nThank you! — ${restaurantName}`;

  return text;
}

/**
 * Send PO email to supplier via the notification service.
 */
async function sendPOToSupplier(db, poId, tenantId) {
  const emailData = await renderPOEmail(db, poId, tenantId);

  if (!emailData.toEmail) {
    throw new Error('No email address for this supplier. Set order_email or email on the supplier profile.');
  }

  // Try to use notificationService
  let notificationService;
  try {
    const ns = require('./notificationService');
    notificationService = typeof ns === 'function' ? new ns(db) : ns;
  } catch {
    throw new Error('Notification service not available. Configure SMTP settings.');
  }

  if (notificationService && typeof notificationService.sendEmail === 'function') {
    await notificationService.sendEmail(emailData.toEmail, emailData.subject, emailData.html);
  } else {
    throw new Error('Email sending not configured. Set up SMTP in Settings.');
  }

  // Update PO status
  await dbRun(db, `UPDATE purchase_orders SET status = 'sent', sent_at = CURRENT_TIMESTAMP, sent_method = 'email', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [poId]);

  // Log status change
  await dbRun(db, `INSERT INTO purchase_order_status_log (po_id, old_status, new_status, notes) VALUES (?, 'review', 'sent', 'Sent via email to ${emailData.toEmail}')`, [poId]);

  return { sent: true, to: emailData.toEmail, subject: emailData.subject };
}

module.exports = {
  renderTemplate,
  renderPOEmail,
  renderPOPlainText,
  sendPOToSupplier,
  getDefaultTemplate,
  buildItemsTableHTML,
  buildItemsTableText,
};

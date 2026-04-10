// apps/api/src/services/marketplaceSync.js
const axios = require('axios');

const MARKETPLACE_API = process.env.MARKETPLACE_API_URL || 'http://localhost:4100';
const SYNC_API_KEY = process.env.MARKETPLACE_SYNC_API_KEY || 'dev-sync-key';

const client = axios.create({
  baseURL: MARKETPLACE_API,
  timeout: 5000,
  headers: { 'X-Sync-Api-Key': SYNC_API_KEY, 'Content-Type': 'application/json' },
});

// Queue for retry on failure
const pendingEvents = [];
let retryTimer = null;

async function send(endpoint, data) {
  try {
    const res = await client.post(endpoint, data);
    return res.data;
  } catch (err) {
    console.error(`[MarketplaceSync] Failed to send to ${endpoint}:`, err.message);
    pendingEvents.push({ endpoint, data, attempts: 0, createdAt: Date.now() });
    scheduleRetry();
    return null;
  }
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    const batch = pendingEvents.splice(0, 10);
    for (const event of batch) {
      if (event.attempts >= 5) {
        console.error(`[MarketplaceSync] Dropping event after 5 attempts:`, event.endpoint);
        continue;
      }
      try {
        await client.post(event.endpoint, event.data);
      } catch {
        event.attempts++;
        pendingEvents.push(event);
      }
    }
    if (pendingEvents.length > 0) scheduleRetry();
  }, 10000); // retry every 10s
}

// --- Public API ---

async function syncMenuIncremental(tenantId, { categories, items, modifierGroups, modifiers }) {
  return send('/api/sync/menu', {
    tkawa_tenant_id: tenantId,
    categories: categories || undefined,
    items: items || undefined,
    modifier_groups: modifierGroups || undefined,
    modifiers: modifiers || undefined,
  });
}

async function syncMenuFull(tenantId) {
  return send('/api/sync/menu/full', { tkawa_tenant_id: tenantId });
}

async function syncItemAvailability(tenantId, posItemId, isAvailable) {
  return send('/api/sync/availability', {
    tkawa_tenant_id: tenantId,
    pos_item_id: posItemId,
    is_available: isAvailable,
  });
}

async function syncOrderStatus(posOrderId, status, tenantId) {
  return send('/api/sync/order-status', {
    pos_order_id: posOrderId,
    status,
    tkawa_tenant_id: tenantId,
  });
}

async function syncRedemption(qrToken, billAmountCents, posOrderId) {
  return send('/api/sync/redemption', {
    qr_token: qrToken,
    bill_amount_cents: billAmountCents,
    pos_order_id: posOrderId,
  });
}

async function syncSaleComplete(posOrderId, totalAmountCents) {
  return send('/api/sync/sale-complete', {
    pos_order_id: posOrderId,
    total_amount_cents: totalAmountCents,
  });
}

async function validateRedemptionCode(code) {
  try {
    const res = await client.post('/api/sync/redemption', { qr_token: code });
    return res.data;
  } catch (err) {
    return { error: err.response?.data?.error || err.message };
  }
}

async function getActiveOffers(tenantId) {
  try {
    // This calls the marketplace API public endpoint filtered by tenant
    const res = await client.get(`/api/venues?tkawa_tenant_id=${tenantId}`);
    return res.data;
  } catch {
    return { offers: [] };
  }
}

function getPendingCount() {
  return pendingEvents.length;
}

module.exports = {
  syncMenuIncremental,
  syncMenuFull,
  syncItemAvailability,
  syncOrderStatus,
  syncRedemption,
  syncSaleComplete,
  validateRedemptionCode,
  getActiveOffers,
  getPendingCount,
};

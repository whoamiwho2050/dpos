import { setupTestServer, teardownTestServer, cleanDatabase, app, request } from './helpers';

let consumerToken: string;
let vendorToken: string;
let venueId: number;
let offerId: number;

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });
beforeEach(async () => { await cleanDatabase(); });

describe('Full Marketplace Flow', () => {
  test('Vendor creates venue → menu → offer; Consumer claims → redeems', async () => {
    // 1. Vendor registers
    const vendorReg = await request(app)
      .post('/api/auth/vendor/register')
      .send({
        email: 'owner@bistro.com', password: 'vendor123', name: 'Chef John',
        venue_name: 'Bistro Jean', venue_slug: 'bistro-jean',
        city: 'Melbourne', address: '50 Flinders Ln',
      });
    expect(vendorReg.status).toBe(201);
    vendorToken = vendorReg.body.token;
    venueId = vendorReg.body.venue.id;

    // 2. Vendor publishes venue
    await request(app)
      .put('/api/vendor/profile')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ is_published: true, cuisine_tags: ['French'], description: 'Fine French bistro' });

    // 3. Vendor adds menu
    const cat = await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Entrees', sort_order: 0 });
    const item = await request(app)
      .post('/api/vendor/menu/items')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ category_id: cat.body.category.id, name: 'French Onion Soup', price_cents: 1600 });
    expect(item.status).toBe(201);

    // 4. Vendor creates offer
    const offer = await request(app)
      .post('/api/vendor/offers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ title: '25% off entrees', discount_type: 'percent', discount_value: 25, offer_type: 'dine_in' });
    expect(offer.status).toBe(201);
    offerId = offer.body.offer.id;

    // 5. Vendor activates offer
    await request(app)
      .put(`/api/vendor/offers/${offerId}/toggle`)
      .set('Authorization', `Bearer ${vendorToken}`);

    // 6. Consumer registers
    const consumerReg = await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@diner.com', password: 'consumer123' });
    expect(consumerReg.status).toBe(201);
    consumerToken = consumerReg.body.token;

    // 7. Consumer browses venues
    const venues = await request(app).get('/api/venues');
    expect(venues.body.venues).toHaveLength(1);
    expect(venues.body.venues[0].name).toBe('Bistro Jean');

    // 8. Consumer views venue detail
    const detail = await request(app).get('/api/venues/bistro-jean');
    expect(detail.body.offers).toHaveLength(1);

    // 9. Consumer views menu
    const menu = await request(app).get('/api/venues/bistro-jean/menu');
    expect(menu.body.categories[0].items[0].name).toBe('French Onion Soup');

    // 10. Consumer browses deals
    const deals = await request(app).get('/api/deals');
    expect(deals.body.deals).toHaveLength(1);

    // 11. Consumer claims deal
    const claim = await request(app)
      .post(`/api/deals/${offerId}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });
    expect(claim.status).toBe(201);
    const qrToken = claim.body.claim.qr_token;
    const shortCode = claim.body.claim.short_code;

    // 12. Consumer checks my deals
    const myDeals = await request(app)
      .get('/api/my-deals')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(myDeals.body.claims).toHaveLength(1);
    expect(myDeals.body.claims[0].status).toBe('claimed');

    // 13. Vendor scans QR code
    const scan = await request(app)
      .post('/api/vendor/redemptions/scan')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ code: shortCode });
    expect(scan.status).toBe(200);
    expect(scan.body.claim.offer_title).toBe('25% off entrees');

    // 14. Vendor confirms redemption
    const redeem = await request(app)
      .post('/api/vendor/redemptions/confirm')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ claimed_offer_id: claim.body.claim.id, bill_amount_cents: 3200, redemption_type: 'dine_in' });
    expect(redeem.status).toBe(200);
    expect(redeem.body.discount_applied_cents).toBe(800); // 25% of 3200

    // 15. Verify deal is now redeemed
    const myDealsAfter = await request(app)
      .get('/api/my-deals')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(myDealsAfter.body.claims[0].status).toBe('redeemed');

    // 16. Vendor checks analytics
    const analytics = await request(app)
      .get('/api/vendor/analytics')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(analytics.body.total_redemptions).toBe(1);
    expect(analytics.body.total_revenue_cents).toBe(3200);
  });
});

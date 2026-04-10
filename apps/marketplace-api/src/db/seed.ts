import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool';
import { initializeDatabase } from './init';

async function seed() {
  await initializeDatabase();
  const pool = getPool();
  const hash = await bcrypt.hash('password123', 10);

  // Seed a consumer
  await pool.query(
    `INSERT INTO consumers (email, password_hash, name, phone, referral_code)
     VALUES ('demo@consumer.com', $1, 'Demo User', '0400000001', 'DEMO1234')
     ON CONFLICT (email) DO NOTHING`,
    [hash]
  );
  const consumer = await pool.query("SELECT id FROM consumers WHERE email = 'demo@consumer.com'");
  const consumerId = consumer.rows[0]?.id;
  if (consumerId) {
    await pool.query('INSERT INTO wallet_accounts (consumer_id) VALUES ($1) ON CONFLICT DO NOTHING', [consumerId]);
    await pool.query('INSERT INTO loyalty_points (consumer_id) VALUES ($1) ON CONFLICT DO NOTHING', [consumerId]);
    await pool.query('INSERT INTO consumer_trust (consumer_id) VALUES ($1) ON CONFLICT (consumer_id) DO NOTHING', [consumerId]);
    await pool.query("INSERT INTO referral_codes (consumer_id, code) VALUES ($1, 'DEMO1234') ON CONFLICT DO NOTHING", [consumerId]);
  }

  // Seed a venue with vendor
  await pool.query(
    `INSERT INTO venues (slug, name, description, city, address, cuisine_tags, lat, lng, is_published, opening_hours)
     VALUES ('demo-pizza', 'Demo Pizza Co', 'The best demo pizza in town', 'Melbourne', '123 Demo St',
             '{Pizza,Italian}', -37.8136, 144.9631, TRUE, '{"mon":"11:00-22:00","tue":"11:00-22:00","wed":"11:00-22:00","thu":"11:00-22:00","fri":"11:00-23:00","sat":"11:00-23:00","sun":"12:00-21:00"}')
     ON CONFLICT (slug) DO NOTHING`
  );
  const venue = await pool.query("SELECT id FROM venues WHERE slug = 'demo-pizza'");
  const venueId = venue.rows[0]?.id;
  if (venueId) {
    await pool.query('INSERT INTO venue_trust (venue_id) VALUES ($1) ON CONFLICT DO NOTHING', [venueId]);
    await pool.query("INSERT INTO venue_subscriptions (venue_id, plan, status) VALUES ($1, 'pro', 'active') ON CONFLICT DO NOTHING", [venueId]);
    await pool.query(
      `INSERT INTO vendor_users (venue_id, email, password_hash, name, role)
       VALUES ($1, 'demo@vendor.com', $2, 'Demo Owner', 'owner')
       ON CONFLICT (email) DO NOTHING`,
      [venueId, hash]
    );

    // Seed menu
    const catResult = await pool.query(
      `INSERT INTO menu_categories (venue_id, name, sort_order)
       VALUES ($1, 'Pizzas', 0) ON CONFLICT DO NOTHING RETURNING id`,
      [venueId]
    );
    const catId = catResult.rows[0]?.id;
    if (catId) {
      const pizzas = [
        { name: 'Margherita', price: 1800, desc: 'Tomato, mozzarella, basil', tags: ['vegetarian'] },
        { name: 'Pepperoni', price: 2200, desc: 'Pepperoni, mozzarella, tomato sauce', tags: [] },
        { name: 'Hawaiian', price: 2000, desc: 'Ham, pineapple, mozzarella', tags: [] },
        { name: 'Veggie Supreme', price: 2100, desc: 'Capsicum, onion, mushroom, olives', tags: ['vegetarian', 'vegan'] },
      ];
      for (const p of pizzas) {
        await pool.query(
          `INSERT INTO menu_items (venue_id, category_id, name, description, price_cents, dietary_tags)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
          [venueId, catId, p.name, p.desc, p.price, p.tags]
        );
      }
    }

    // Seed offers
    await pool.query(
      `INSERT INTO offers (venue_id, title, description, discount_type, discount_value, status, offer_type, valid_until)
       VALUES ($1, '20% off lunch', 'Valid weekdays 11am-2pm', 'percent', 20, 'active', 'both', NOW() + INTERVAL '30 days')
       ON CONFLICT DO NOTHING`,
      [venueId]
    );
    await pool.query(
      `INSERT INTO offers (venue_id, title, description, discount_type, discount_value, status, offer_type, min_spend_cents, valid_until)
       VALUES ($1, '$10 off dinner', 'Min spend $40', 'fixed', 10, 'active', 'dine_in', 4000, NOW() + INTERVAL '30 days')
       ON CONFLICT DO NOTHING`,
      [venueId]
    );
  }

  console.log('Seed data created successfully');
  console.log('Consumer login: demo@consumer.com / password123');
  console.log('Vendor login: demo@vendor.com / password123');
  await closePool();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

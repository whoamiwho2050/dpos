/**
 * One-time migration: populates kitchen_items, kitchen_item_bom, menu_item_components,
 * and inventory_transactions from the legacy stock / recipes / menu_item_ingredients tables.
 *
 * Safe to run multiple times — checks for existing data before migrating.
 * Called from server startup after schema init.
 */

const RECIPE_ID_OFFSET = 100000; // Offset recipe IDs to avoid PK collision with stock IDs

module.exports = function migrateToKitchenItems(db) {
  return new Promise((resolve, reject) => {
    // Check if migration already ran
    db.get(`SELECT COUNT(*) as cnt FROM kitchen_items`, (err, row) => {
      if (err) { resolve(); return; } // table doesn't exist yet, skip
      if (row && row.cnt > 0) { resolve(); return; } // already migrated

      console.log('[Migration] Migrating stock + recipes → kitchen_items...');

      db.serialize(() => {
        // ── Step 1: Migrate stock → kitchen_items (type='purchased') ──
        db.run(`
          INSERT INTO kitchen_items (
            id, tenant_id, name, description, category, item_type,
            unit, quantity_on_hand, min_threshold, cost_per_unit,
            supplier_id, barcode, track_expiry, expiry_date, expiry_alert_days,
            is_active, created_at, updated_at
          )
          SELECT
            s.id,
            COALESCE(s.tenant_id, 1),
            s.name,
            NULL,
            COALESCE(s.category, 'raw'),
            'purchased',
            COALESCE(s.unit, 'each'),
            COALESCE(s.quantity, 0),
            COALESCE(s.min_threshold, 0),
            COALESCE(s.cost_per_unit, 0),
            s.supplier_id,
            NULL,
            COALESCE(s.track_expiry, 0),
            s.expiry_date,
            COALESCE(s.expiry_alert_days, 7),
            1,
            s.created_at,
            s.updated_at
          FROM stock s
        `, (err) => {
          if (err) console.warn('[Migration] stock → kitchen_items:', err.message);
        });

        // ── Step 2: Migrate recipes → kitchen_items (type='produced') ──
        db.run(`
          INSERT INTO kitchen_items (
            id, tenant_id, name, description, category, item_type,
            unit, quantity_on_hand, par_level,
            yield_quantity, yield_unit, prep_time_mins,
            station_id, shelf_life_hours, difficulty,
            instructions, chef_notes, allergens, image_url,
            computed_cost_per_unit, is_active, created_at, updated_at
          )
          SELECT
            r.id + ${RECIPE_ID_OFFSET},
            COALESCE(r.tenant_id, 1),
            r.name,
            r.description,
            COALESCE(r.category, 'prep_item'),
            'produced',
            COALESCE(r.yield_unit, 'portion'),
            0,
            COALESCE(r.par_level, 0),
            COALESCE(r.yield_quantity, 1),
            r.yield_unit,
            r.prep_time_mins,
            r.station_id,
            r.shelf_life_hours,
            COALESCE(r.difficulty, 'medium'),
            r.instructions,
            r.chef_notes,
            r.allergens,
            r.image_url,
            r.cost_per_yield,
            COALESCE(r.is_active, 1),
            r.created_at,
            r.updated_at
          FROM recipes r
        `, (err) => {
          if (err) console.warn('[Migration] recipes → kitchen_items:', err.message);
        });

        // ── Step 3: Set produced items' on-hand from latest prep_counts ──
        db.run(`
          UPDATE kitchen_items SET quantity_on_hand = (
            SELECT pc.quantity_on_hand FROM prep_counts pc
            WHERE pc.recipe_id = kitchen_items.id - ${RECIPE_ID_OFFSET}
            AND pc.id = (SELECT MAX(pc2.id) FROM prep_counts pc2 WHERE pc2.recipe_id = pc.recipe_id)
          ) WHERE item_type = 'produced'
            AND EXISTS (SELECT 1 FROM prep_counts pc3 WHERE pc3.recipe_id = kitchen_items.id - ${RECIPE_ID_OFFSET})
        `, (err) => {
          if (err) console.warn('[Migration] prep_counts → kitchen_items.quantity_on_hand:', err.message);
        });

        // ── Step 4: Migrate recipe_ingredients → kitchen_item_bom ──
        db.run(`
          INSERT INTO kitchen_item_bom (parent_id, child_id, quantity, unit, sort_order, notes)
          SELECT
            ri.recipe_id + ${RECIPE_ID_OFFSET},
            CASE
              WHEN ri.stock_id IS NOT NULL THEN ri.stock_id
              ELSE ri.sub_recipe_id + ${RECIPE_ID_OFFSET}
            END,
            ri.quantity,
            ri.unit,
            COALESCE(ri.sort_order, 0),
            ri.notes
          FROM recipe_ingredients ri
          WHERE ri.stock_id IS NOT NULL OR ri.sub_recipe_id IS NOT NULL
        `, (err) => {
          if (err) console.warn('[Migration] recipe_ingredients → kitchen_item_bom:', err.message);
        });

        // ── Step 5: Migrate menu_item_recipes → menu_item_components ──
        db.run(`
          INSERT OR IGNORE INTO menu_item_components (menu_item_id, kitchen_item_id, quantity)
          SELECT mir.menu_item_id, mir.recipe_id + ${RECIPE_ID_OFFSET}, mir.quantity
          FROM menu_item_recipes mir
        `, (err) => {
          if (err) console.warn('[Migration] menu_item_recipes → menu_item_components:', err.message);
        });

        // ── Step 6: Migrate menu_item_ingredients (for items without recipes) → menu_item_components ──
        db.run(`
          INSERT OR IGNORE INTO menu_item_components (menu_item_id, kitchen_item_id, quantity)
          SELECT mii.menu_item_id, mii.stock_id, mii.quantity_required
          FROM menu_item_ingredients mii
          WHERE mii.menu_item_id NOT IN (SELECT menu_item_id FROM menu_item_recipes)
        `, (err) => {
          if (err) console.warn('[Migration] menu_item_ingredients → menu_item_components:', err.message);
        });

        // ── Step 7: Migrate stock_transactions → inventory_transactions ──
        db.run(`
          INSERT INTO inventory_transactions (
            kitchen_item_id, quantity_change, quantity_before, quantity_after,
            transaction_type, reason_code, reference_id, user_id,
            cost_at_transaction, notes, tenant_id, created_at
          )
          SELECT
            st.stock_id,
            st.quantity_change,
            st.quantity_before,
            st.quantity_after,
            st.transaction_type,
            st.reason_code,
            st.reference_id,
            st.user_id,
            st.cost_at_transaction,
            st.notes,
            st.tenant_id,
            st.created_at
          FROM stock_transactions st
        `, (err) => {
          if (err) console.warn('[Migration] stock_transactions → inventory_transactions:', err.message);
        });

        // ── Step 8: Bridge columns on existing tables ──
        // Update prep_list_items to reference kitchen_item_id
        db.run(`
          UPDATE prep_list_items SET kitchen_item_id = recipe_id + ${RECIPE_ID_OFFSET}
          WHERE recipe_id IS NOT NULL AND kitchen_item_id IS NULL
        `, (err) => {
          if (err) console.warn('[Migration] prep_list_items.kitchen_item_id:', err.message);
        });

        db.run(`
          UPDATE prep_list_items SET kitchen_item_id = stock_id
          WHERE stock_id IS NOT NULL AND kitchen_item_id IS NULL
        `, (err) => {
          if (err) console.warn('[Migration] prep_list_items.kitchen_item_id (stock):', err.message);
        });

        // Update waste_log to reference kitchen_item_id
        db.run(`
          UPDATE waste_log SET kitchen_item_id = stock_id
          WHERE stock_id IS NOT NULL AND kitchen_item_id IS NULL
        `, (err) => {
          if (err) console.warn('[Migration] waste_log.kitchen_item_id:', err.message);
        });

        db.run(`
          UPDATE waste_log SET kitchen_item_id = recipe_id + ${RECIPE_ID_OFFSET}
          WHERE recipe_id IS NOT NULL AND kitchen_item_id IS NULL
        `, (err) => {
          if (err) console.warn('[Migration] waste_log.kitchen_item_id (recipe):', err.message);
        });

        // Update purchase_order_items to reference kitchen_item_id
        db.run(`
          UPDATE purchase_order_items SET kitchen_item_id = stock_id
          WHERE kitchen_item_id IS NULL
        `, (err) => {
          if (err) console.warn('[Migration] purchase_order_items.kitchen_item_id:', err.message);
        });

        // Sentinel — resolve after all migration queries complete
        db.run('SELECT 1', [], (err) => {
          if (err) reject(err);
          else {
            console.log('[Migration] kitchen_items migration complete.');
            resolve();
          }
        });
      });
    });
  });
};

module.exports.RECIPE_ID_OFFSET = RECIPE_ID_OFFSET;

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const menuImportOcr = require('../services/menuImportOcr');
const marketplaceSync = require('../services/marketplaceSync');

const menuImportStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const safe = (file.originalname || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `menu-import-${Date.now()}-${safe}`);
  },
});
const menuImportUpload = multer({
  storage: menuImportStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const okExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext);
    const okMime =
      file.mimetype === 'application/pdf' ||
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (okExt && okMime) return cb(null, true);
    cb(new Error('Only JPEG, PNG, WebP, and PDF files are allowed'));
  },
});

module.exports = (db, { authenticateToken, requirePermission, emitUpdate, routeAndPrint }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({ error: 'Tenant context required', message: 'Send X-Tenant-ID header or JWT with tenant_id.' });
    }
    req.tenantId = tid;
    next();
  });


// Get all menu items (public for POS, but can be protected)
router.get('/api/menu-items', (req, res) => {
  const { category_id, course_type, featured, available_only } = req.query;
  let query = `SELECT mi.*, mc.name as category_name, mc.color as category_color, c.name as default_course_name, ps.name as station_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    LEFT JOIN print_stations ps ON mi.print_station_id = ps.id
    WHERE mi.tenant_id = ?`;
  const params = [req.tenantId];

  if (category_id) { query += ` AND mi.category_id = ?`; params.push(category_id); }
  if (course_type) { query += ` AND mi.course_type = ?`; params.push(course_type); }
  if (featured === 'true') { query += ` AND mi.is_featured = 1`; }
  if (available_only === 'true') { query += ` AND mi.is_available = 1`; }
  query += ` AND (mi.is_86d IS NULL OR mi.is_86d = 0)`; // Exclude 86'd items
  query += ` ORDER BY mc.display_order, mi.display_order, mi.category, mi.name`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    // Get tags for all items
    const itemIds = (rows || []).map(r => r.id);
    if (itemIds.length === 0) return res.json([]);

    db.all(`SELECT mit.menu_item_id, dt.* FROM menu_item_tags mit 
      INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
      WHERE mit.menu_item_id IN (${itemIds.map(() => '?').join(',')})`, itemIds, (err, tags) => {
      if (err) return res.json(rows); // fallback without tags

      const result = rows.map(item => ({
        ...item,
        tags: (tags || []).filter(t => t.menu_item_id === item.id)
      }));
      res.json(result);
    });
  });
});

// Get available menu items — MUST be before :id route
// By default returns all tenant items that are enabled (is_available) and not 86'd.
// Category-level schedule (breakfast hours, weekday-only, etc.) is NOT applied here so
// staff POS always sees the full menu; optional strict mode for kiosks / customer views.
router.get('/api/menu-items/available', (req, res) => {
  const strictSchedule =
    req.query.schedule === 'strict' ||
    req.query.apply_category_schedule === '1' ||
    req.query.apply_category_schedule === 'true';

  const now = new Date();
  const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const currentDay = days[now.getDay()];

  db.all(
    `SELECT mi.*, mc.name as category_name,
      mc.available_from AS category_available_from,
      mc.available_until AS category_available_until,
      mc.available_days AS category_available_days,
      mc.color as category_color,
      c.name as default_course_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    WHERE mi.tenant_id = ? AND mi.is_available = 1 AND (mi.is_86d IS NULL OR mi.is_86d = 0)
    ORDER BY mc.display_order, mi.display_order, mi.name`,
    [req.tenantId],
    (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      let filtered = items || [];
      if (strictSchedule) {
        filtered = filtered.filter((item) => {
          const from = item.category_available_from;
          const until = item.category_available_until;
          const dayStr = item.category_available_days;
          if (from && until) {
            if (currentTime < from || currentTime > until) return false;
          }
          if (dayStr) {
            const availDays = String(dayStr)
              .split(',')
              .map((d) => d.trim())
              .filter(Boolean);
            if (availDays.length > 0 && !availDays.includes(currentDay)) return false;
          }
          return true;
        });
      }

    // Get tags for each item
    const itemIds = filtered.map(i => i.id);
    if (itemIds.length === 0) return res.json([]);

    db.all(`SELECT mit.menu_item_id, dt.* FROM menu_item_tags mit 
      INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
      WHERE mit.menu_item_id IN (${itemIds.map(() => '?').join(',')})`, itemIds, (err, tags) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = filtered.map(item => ({
        ...item,
        tags: (tags || []).filter(t => t.menu_item_id === item.id)
      }));
      res.json(result);
    });
  });
});

// Import menu from PDF / image (OCR) — MUST be before /api/menu-items/:id
router.post(
  '/api/menu-items/import-preview',
  authenticateToken,
  requirePermission('menu.edit'),
  (req, res, next) => {
    menuImportUpload.single('menu')(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
      next();
    });
  },
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const filePath = req.file.path;
    const cleanup = () => {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (_) {
        /* ignore */
      }
    };

    db.all(
      `SELECT id, name FROM menu_categories WHERE tenant_id = ? ORDER BY display_order, name`,
      [req.tenantId],
      (err, categories) => {
        if (err) {
          cleanup();
          return res.status(500).json({ error: err.message });
        }
        db.all(`SELECT id, name FROM menu_items WHERE tenant_id = ?`, [req.tenantId], (err2, existing) => {
          if (err2) {
            cleanup();
            return res.status(500).json({ error: err2.message });
          }
          menuImportOcr
            .buildImportPreview(filePath, req.file.originalname, existing || [], categories || [])
            .then((preview) => {
              cleanup();
              res.json(preview);
            })
            .catch((e) => {
              cleanup();
              if (e.code === 'SCANNED_OR_EMPTY_PDF') {
                return res.status(400).json({ error: e.message, code: e.code });
              }
              return res.status(500).json({ error: e.message || 'Failed to process file' });
            });
        });
      }
    );
  }
);

router.post('/api/menu-items/import-commit', authenticateToken, requirePermission('menu.edit'), (req, res) => {
  const { items } = req.body || {};
  menuImportOcr.commitMenuImportItems(db, req.tenantId, items, emitUpdate, res);
});

// Get single menu item with modifiers, ingredients, tags, modifier groups
router.get('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;
  
  db.get(`SELECT mi.*, mc.name as category_name, c.name as default_course_name, ps.name as station_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    LEFT JOIN print_stations ps ON mi.print_station_id = ps.id
    WHERE mi.id = ? AND mi.tenant_id = ?`, [id, req.tenantId], (err, item) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!item) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Get modifiers
    db.all(`SELECT m.* FROM modifiers m 
            INNER JOIN menu_item_modifiers mim ON m.id = mim.modifier_id 
            WHERE mim.menu_item_id = ?`, [id], (err, modifiers) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get ingredients
      db.all(`SELECT s.*, mii.quantity_required FROM stock s
              INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
              WHERE mii.menu_item_id = ?`, [id], (err, ingredients) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Get tags
        db.all(`SELECT dt.* FROM dietary_tags dt 
                INNER JOIN menu_item_tags mit ON dt.id = mit.tag_id
                WHERE mit.menu_item_id = ?`, [id], (err, tags) => {
          if (err) tags = [];

          // Get modifier groups
          db.all(`SELECT mg.* FROM modifier_groups mg
                  INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id
                  WHERE mimg.menu_item_id = ?`, [id], (err, modifierGroups) => {
            if (err) modifierGroups = [];

            res.json({
              ...item,
              modifiers: modifiers || [],
              ingredients: ingredients || [],
              tags: tags || [],
              modifier_groups: modifierGroups || [],
              tag_ids: (tags || []).map(t => t.id),
              modifier_group_ids: (modifierGroups || []).map(g => g.id)
            });
          });
        });
      });
    });
  });
});

// Create menu item
router.post('/api/menu-items', (req, res) => {
  const { name, description, price, category, image_url, is_available, modifiers, ingredients,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tag_ids, modifier_group_ids } = req.body;

  if (!name || !price) {
    return res.status(400).json({ error: 'Name and price are required' });
  }

  db.run(`INSERT INTO menu_items (name, description, price, category, image_url, is_available,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description || null, price, category || null, image_url || null, is_available !== undefined ? is_available : 1,
     category_id || null, preparation_time || null, calories || null, tax_rate || 0, display_order || 0,
     is_featured ? 1 : 0, is_seasonal ? 1 : 0, course_type || null, default_course_id || null,
     spice_level || 0, serving_size || null, print_station_id || null, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const menuItemId = this.lastID;

      // Add modifiers if provided
      if (modifiers && modifiers.length > 0) {
        const stmt = db.prepare(`INSERT INTO menu_item_modifiers (menu_item_id, modifier_id) VALUES (?, ?)`);
        modifiers.forEach(modifierId => {
          stmt.run([menuItemId, modifierId]);
        });
        stmt.finalize();
      }

      // Add ingredients if provided
      if (ingredients && ingredients.length > 0) {
        const stmt = db.prepare(`INSERT INTO menu_item_ingredients (menu_item_id, stock_id, quantity_required) VALUES (?, ?, ?)`);
        ingredients.forEach(({ stock_id, quantity_required }) => {
          stmt.run([menuItemId, stock_id, quantity_required || 1]);
        });
        stmt.finalize();
      }

      // Add tags if provided
      if (tag_ids && tag_ids.length > 0) {
        const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
        tag_ids.forEach(tagId => stmt.run([menuItemId, tagId]));
        stmt.finalize();
      }

      // Add modifier groups if provided
      if (modifier_group_ids && modifier_group_ids.length > 0) {
        const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
        modifier_group_ids.forEach(gid => stmt.run([menuItemId, gid]));
        stmt.finalize();
      }

      // Emit real-time update
      db.get(`SELECT * FROM menu_items WHERE id = ?`, [menuItemId], (err, item) => {
        if (!err && item) {
          emitUpdate('menu-item:created', item);
          emitUpdate('menu-items:updated', null); // Signal to refresh list
        }
      });

      res.status(201).json({ id: menuItemId, message: 'Menu item created successfully' });

      // Fire-and-forget: sync new item to marketplace
      if (req.tenantId) {
        marketplaceSync.syncMenuIncremental(req.tenantId, {
          items: [{
            pos_id: menuItemId,
            pos_category_id: category_id || null,
            name,
            description: description || null,
            price_cents: Math.round((price || 0) * 100),
            is_available: is_available !== undefined ? !!is_available : true,
          }],
        }).catch(() => {});
      }
    }
  );
});

// Update menu item
router.put('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;
  const { name, description, price, category, image_url, is_available, modifiers, ingredients,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tag_ids, modifier_group_ids } = req.body;

  db.run(`UPDATE menu_items 
          SET name = ?, description = ?, price = ?, category = ?, image_url = ?, is_available = ?,
          category_id = ?, preparation_time = ?, calories = ?, tax_rate = ?, display_order = ?,
          is_featured = ?, is_seasonal = ?, course_type = ?, default_course_id = ?,
          spice_level = ?, serving_size = ?, print_station_id = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [name, description, price, category, image_url, is_available,
     category_id || null, preparation_time || null, calories || null, tax_rate || 0, display_order || 0,
     is_featured ? 1 : 0, is_seasonal ? 1 : 0, course_type || null, default_course_id || null,
     spice_level || 0, serving_size || null, print_station_id || null, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Menu item not found' });
      }

      // Update modifiers
      if (modifiers !== undefined) {
        db.run(`DELETE FROM menu_item_modifiers WHERE menu_item_id = ?`, [id], () => {
          if (modifiers.length > 0) {
            const stmt = db.prepare(`INSERT INTO menu_item_modifiers (menu_item_id, modifier_id) VALUES (?, ?)`);
            modifiers.forEach(modifierId => {
              stmt.run([id, modifierId]);
            });
            stmt.finalize();
          }
        });
      }

      // Update ingredients
      if (ingredients !== undefined) {
        db.run(`DELETE FROM menu_item_ingredients WHERE menu_item_id = ?`, [id], () => {
          if (ingredients.length > 0) {
            const stmt = db.prepare(`INSERT INTO menu_item_ingredients (menu_item_id, stock_id, quantity_required) VALUES (?, ?, ?)`);
            ingredients.forEach(({ stock_id, quantity_required }) => {
              stmt.run([id, stock_id, quantity_required || 1]);
            });
            stmt.finalize();
          }
        });
      }

      // Update tags
      if (tag_ids !== undefined) {
        db.run(`DELETE FROM menu_item_tags WHERE menu_item_id = ?`, [id], () => {
          if (tag_ids.length > 0) {
            const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
            tag_ids.forEach(tagId => stmt.run([id, tagId]));
            stmt.finalize();
          }
        });
      }

      // Update modifier groups
      if (modifier_group_ids !== undefined) {
        db.run(`DELETE FROM menu_item_modifier_groups WHERE menu_item_id = ?`, [id], () => {
          if (modifier_group_ids.length > 0) {
            const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
            modifier_group_ids.forEach(gid => stmt.run([id, gid]));
            stmt.finalize();
          }
        });
      }

      // Emit real-time update
      db.get(`SELECT * FROM menu_items WHERE id = ?`, [id], (err, item) => {
        if (!err && item) {
          emitUpdate('menu-item:updated', item);
          emitUpdate('menu-items:updated', null); // Signal to refresh list
        }
      });

      res.json({ message: 'Menu item updated successfully' });

      // Fire-and-forget: sync updated item to marketplace
      if (req.tenantId) {
        marketplaceSync.syncMenuIncremental(req.tenantId, {
          items: [{
            pos_id: id,
            pos_category_id: category_id || null,
            name,
            description: description || null,
            price_cents: Math.round((price || 0) * 100),
            is_available: is_available !== undefined ? !!is_available : true,
          }],
        }).catch(() => {});
      }
    }
  );
});

// Delete menu item
router.delete('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM menu_items WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    
    // Emit real-time update
    emitUpdate('menu-item:deleted', { id });
    emitUpdate('menu-items:updated', null); // Signal to refresh list

    res.json({ message: 'Menu item deleted successfully' });

    // Fire-and-forget: sync deletion to marketplace (mark unavailable)
    if (req.tenantId) {
      marketplaceSync.syncItemAvailability(req.tenantId, id, false).catch(() => {});
    }
  });
});

// ==================== MODIFIERS API ====================

// Get all modifiers
router.get('/api/modifiers', (req, res) => {
  db.all(`SELECT * FROM modifiers WHERE tenant_id = ? ORDER BY type, name`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create modifier
router.post('/api/modifiers', (req, res) => {
  const { name, type, price_adjustment } = req.body;

  if (!name || !type) {
    return res.status(400).json({ error: 'Name and type are required' });
  }

  db.run(`INSERT INTO modifiers (name, type, price_adjustment, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, type, price_adjustment || 0, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      const modifierId = this.lastID;
      // Emit real-time update
      db.get(`SELECT * FROM modifiers WHERE id = ?`, [modifierId], (err, modifier) => {
        if (!err && modifier) {
          emitUpdate('modifier:created', modifier);
          emitUpdate('modifiers:updated', null);
        }
      });
      res.status(201).json({ id: modifierId, message: 'Modifier created successfully' });
    }
  );
});

// Update modifier
router.put('/api/modifiers/:id', (req, res) => {
  const id = req.params.id;
  const { name, type, price_adjustment } = req.body;

  db.run(`UPDATE modifiers SET name = ?, type = ?, price_adjustment = ? WHERE id = ? AND tenant_id = ?`,
    [name, type, price_adjustment || 0, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Modifier not found' });
      }
      // Emit real-time update
      db.get(`SELECT * FROM modifiers WHERE id = ?`, [id], (err, modifier) => {
        if (!err && modifier) {
          emitUpdate('modifier:updated', modifier);
          emitUpdate('modifiers:updated', null);
        }
      });
      res.json({ message: 'Modifier updated successfully' });
    }
  );
});

// Delete modifier
router.delete('/api/modifiers/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM modifiers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Modifier not found' });
    }
    // Emit real-time update
    emitUpdate('modifier:deleted', { id });
    emitUpdate('modifiers:updated', null);
    res.json({ message: 'Modifier deleted successfully' });
  });
});

router.get('/api/menu-categories', (req, res) => {
  const { active_only, time } = req.query;
  let query = `SELECT mc.*, ps.name as station_name FROM menu_categories mc LEFT JOIN print_stations ps ON mc.print_station_id = ps.id`;
  const conditions = [];
  if (active_only === 'true') conditions.push('mc.is_active = 1');
  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY mc.display_order, mc.name';

  db.all(query, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });

    // If time filter, filter by availability
    let filtered = rows;
    if (time) {
      const now = new Date();
      const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const currentDay = days[now.getDay()];
      filtered = rows.filter(cat => {
        if (cat.available_from && cat.available_until) {
          if (currentTime < cat.available_from || currentTime > cat.available_until) return false;
        }
        if (cat.available_days) {
          const availDays = cat.available_days.split(',').map(d => d.trim());
          if (!availDays.includes(currentDay)) return false;
        }
        return true;
      });
    }

    // Build tree structure
    const buildTree = (items, parentId = null) => {
      return items
        .filter(item => item.parent_id === parentId)
        .map(item => ({
          ...item,
          children: buildTree(items, item.id)
        }));
    };
    const tree = buildTree(filtered);
    res.json({ categories: filtered, tree });
  });
});

// Get single menu category
router.get('/api/menu-categories/:id', (req, res) => {
  db.get(`SELECT mc.*, ps.name as station_name FROM menu_categories mc LEFT JOIN print_stations ps ON mc.print_station_id = ps.id WHERE mc.id = ? AND mc.tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Category not found' });
    res.json(row);
  });
});

// Create menu category
router.post('/api/menu-categories', (req, res) => {
  const { name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO menu_categories (name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description, parent_id || null, display_order || 0, icon, color, is_active !== undefined ? is_active : 1, available_from, available_until, available_days, print_station_id || null, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('menu-categories:updated', null);
      res.status(201).json({ id: this.lastID, message: 'Category created' });
    }
  );
});

// Update menu category
router.put('/api/menu-categories/:id', (req, res) => {
  const { name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id } = req.body;

  db.run(`UPDATE menu_categories SET name=?, description=?, parent_id=?, display_order=?, icon=?, color=?, is_active=?, available_from=?, available_until=?, available_days=?, print_station_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, description, parent_id || null, display_order || 0, icon, color, is_active !== undefined ? is_active : 1, available_from, available_until, available_days, print_station_id || null, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Category not found' });
      emitUpdate('menu-categories:updated', null);
      res.json({ message: 'Category updated' });
    }
  );
});

// Delete menu category
router.delete('/api/menu-categories/:id', (req, res) => {
  // Set children to no parent, unlink items
  db.run(`UPDATE menu_categories SET parent_id = NULL WHERE parent_id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
  db.run(`UPDATE menu_items SET category_id = NULL WHERE category_id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
  db.run(`DELETE FROM menu_categories WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Category not found' });
    emitUpdate('menu-categories:updated', null);
    res.json({ message: 'Category deleted' });
  });
});

// Reorder categories
router.put('/api/menu-categories/reorder', (req, res) => {
  const { orders } = req.body; // [{id, display_order}]
  if (!orders || !Array.isArray(orders)) return res.status(400).json({ error: 'Orders array required' });
  
  const stmt = db.prepare(`UPDATE menu_categories SET display_order = ? WHERE id = ? AND tenant_id = ?`);
  orders.forEach(o => stmt.run([o.display_order, o.id, req.tenantId]));
  stmt.finalize();
  emitUpdate('menu-categories:updated', null);
  res.json({ message: 'Reordered' });
});

// ==================== DIETARY TAGS API ====================

// Get all dietary tags
router.get('/api/dietary-tags', (req, res) => {
  db.all(`SELECT * FROM dietary_tags WHERE tenant_id = ? ORDER BY type, name`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Create dietary tag
router.post('/api/dietary-tags', (req, res) => {
  const { name, type, icon, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO dietary_tags (name, type, icon, color, tenant_id) VALUES (?, ?, ?, ?, ?)`,
    [name, type || 'dietary', icon, color, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Tag created' });
    }
  );
});

// Delete dietary tag
router.delete('/api/dietary-tags/:id', (req, res) => {
  db.run(`DELETE FROM menu_item_tags WHERE tag_id = ?`, [req.params.id]);
  db.run(`DELETE FROM dietary_tags WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Tag not found' });
    res.json({ message: 'Tag deleted' });
  });
});

// Get tags for a menu item
router.get('/api/menu-items/:id/tags', (req, res) => {
  db.all(`SELECT dt.* FROM dietary_tags dt INNER JOIN menu_item_tags mit ON dt.id = mit.tag_id WHERE mit.menu_item_id = ? AND dt.tenant_id = ?`, [req.params.id, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Set tags for a menu item
router.post('/api/menu-items/:id/tags', (req, res) => {
  const { tag_ids } = req.body;
  const itemId = req.params.id;

  db.run(`DELETE FROM menu_item_tags WHERE menu_item_id = ?`, [itemId], () => {
    if (tag_ids && tag_ids.length > 0) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
      tag_ids.forEach(tagId => stmt.run([itemId, tagId]));
      stmt.finalize();
    }
    res.json({ message: 'Tags updated' });
  });
});

// ==================== MODIFIER GROUPS API ====================

// Get all modifier groups with their modifiers
router.get('/api/modifier-groups', (req, res) => {
  db.all(`SELECT * FROM modifier_groups WHERE tenant_id = ? ORDER BY display_order, name`, [req.tenantId], (err, groups) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM modifiers WHERE tenant_id = ? ORDER BY display_order, name`, [req.tenantId], (err, modifiers) => {
      if (err) return res.status(500).json({ error: err.message });

      const groupsWithModifiers = groups.map(g => ({
        ...g,
        modifiers: (modifiers || []).filter(m => m.group_id === g.id)
      }));
      res.json(groupsWithModifiers);
    });
  });
});

// Create modifier group
router.post('/api/modifier-groups', (req, res) => {
  const { name, display_order, is_required, min_selections, max_selections } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO modifier_groups (name, display_order, is_required, min_selections, max_selections, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
    [name, display_order || 0, is_required ? 1 : 0, min_selections || 0, max_selections || 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('modifier-groups:updated', null);
      res.status(201).json({ id: this.lastID, message: 'Modifier group created' });
    }
  );
});

// Update modifier group
router.put('/api/modifier-groups/:id', (req, res) => {
  const { name, display_order, is_required, min_selections, max_selections } = req.body;

  db.run(`UPDATE modifier_groups SET name=?, display_order=?, is_required=?, min_selections=?, max_selections=? WHERE id=?`,
    [name, display_order || 0, is_required ? 1 : 0, min_selections || 0, max_selections || 0, req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Modifier group not found' });
      emitUpdate('modifier-groups:updated', null);
      res.json({ message: 'Modifier group updated' });
    }
  );
});

// Delete modifier group
router.delete('/api/modifier-groups/:id', (req, res) => {
  db.run(`UPDATE modifiers SET group_id = NULL WHERE group_id = ?`, [req.params.id]);
  db.run(`DELETE FROM modifier_groups WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Modifier group not found' });
    emitUpdate('modifier-groups:updated', null);
    res.json({ message: 'Modifier group deleted' });
  });
});

// Get modifier groups for a menu item
router.get('/api/menu-items/:id/modifier-groups', (req, res) => {
  db.all(`SELECT mg.* FROM modifier_groups mg 
    INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id 
    WHERE mimg.menu_item_id = ? AND mg.tenant_id = ?
    ORDER BY mg.display_order`, [req.params.id, req.tenantId], (err, groups) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM modifiers WHERE group_id IN (${groups.map(() => '?').join(',') || '0'}) AND tenant_id = ?`, 
      [...groups.map(g => g.id), req.tenantId], (err, modifiers) => {
      if (err) return res.status(500).json({ error: err.message });
      const result = groups.map(g => ({
        ...g,
        modifiers: (modifiers || []).filter(m => m.group_id === g.id)
      }));
      res.json(result);
    });
  });
});

// Set modifier groups for a menu item
router.post('/api/menu-items/:id/modifier-groups', (req, res) => {
  const { group_ids } = req.body;
  const itemId = req.params.id;

  db.run(`DELETE FROM menu_item_modifier_groups WHERE menu_item_id = ?`, [itemId], () => {
    if (group_ids && group_ids.length > 0) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
      group_ids.forEach(gid => stmt.run([itemId, gid]));
      stmt.finalize();
    }
    res.json({ message: 'Modifier groups updated' });
  });
});

// ==================== COMBO MEALS API ====================

// Get all combo meals
router.get('/api/combo-meals', (req, res) => {
  db.all(`SELECT cm.*, mc.name as category_name FROM combo_meals cm LEFT JOIN menu_categories mc ON cm.category_id = mc.id WHERE cm.tenant_id = ? ORDER BY cm.name`, [req.tenantId], (err, combos) => {
    if (err) return res.status(500).json({ error: err.message });

    if (!combos || combos.length === 0) return res.json([]);

    const comboIds = combos.map(c => c.id);
    db.all(`SELECT cmi.*, mi.name as item_name, mi.price as item_price FROM combo_meal_items cmi
      INNER JOIN menu_items mi ON cmi.menu_item_id = mi.id
      WHERE cmi.combo_id IN (${comboIds.map(() => '?').join(',')})`, comboIds, (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = combos.map(c => ({
        ...c,
        items: (items || []).filter(i => i.combo_id === c.id)
      }));
      res.json(result);
    });
  });
});

// Get single combo meal
router.get('/api/combo-meals/:id', (req, res) => {
  db.get(`SELECT cm.*, mc.name as category_name FROM combo_meals cm LEFT JOIN menu_categories mc ON cm.category_id = mc.id WHERE cm.id = ? AND cm.tenant_id = ?`, [req.params.id, req.tenantId], (err, combo) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!combo) return res.status(404).json({ error: 'Combo meal not found' });

    db.all(`SELECT cmi.*, mi.name as item_name, mi.price as item_price FROM combo_meal_items cmi
      INNER JOIN menu_items mi ON cmi.menu_item_id = mi.id WHERE cmi.combo_id = ?`, [combo.id], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...combo, items: items || [] });
    });
  });
});

// Create combo meal
router.post('/api/combo-meals', (req, res) => {
  const { name, description, price, discount_type, discount_value, is_active, category_id, image_url, items } = req.body;
  if (!name || !price) return res.status(400).json({ error: 'Name and price are required' });

  db.run(`INSERT INTO combo_meals (name, description, price, discount_type, discount_value, is_active, category_id, image_url, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description, price, discount_type || 'fixed', discount_value || 0, is_active !== undefined ? is_active : 1, category_id, image_url, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const comboId = this.lastID;

      if (items && items.length > 0) {
        const stmt = db.prepare(`INSERT INTO combo_meal_items (combo_id, menu_item_id, is_required, group_name) VALUES (?, ?, ?, ?)`);
        items.forEach(item => stmt.run([comboId, item.menu_item_id, item.is_required !== undefined ? item.is_required : 1, item.group_name || null]));
        stmt.finalize();
      }
      emitUpdate('combo-meals:updated', null);
      res.status(201).json({ id: comboId, message: 'Combo meal created' });
    }
  );
});

// Update combo meal
router.put('/api/combo-meals/:id', (req, res) => {
  const { name, description, price, discount_type, discount_value, is_active, category_id, image_url, items } = req.body;

  db.run(`UPDATE combo_meals SET name=?, description=?, price=?, discount_type=?, discount_value=?, is_active=?, category_id=?, image_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, description, price, discount_type || 'fixed', discount_value || 0, is_active !== undefined ? is_active : 1, category_id, image_url, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Combo meal not found' });

      if (items !== undefined) {
        db.run(`DELETE FROM combo_meal_items WHERE combo_id = ?`, [req.params.id], () => {
          if (items.length > 0) {
            const stmt = db.prepare(`INSERT INTO combo_meal_items (combo_id, menu_item_id, is_required, group_name) VALUES (?, ?, ?, ?)`);
            items.forEach(item => stmt.run([req.params.id, item.menu_item_id, item.is_required !== undefined ? item.is_required : 1, item.group_name || null]));
            stmt.finalize();
          }
        });
      }
      emitUpdate('combo-meals:updated', null);
      res.json({ message: 'Combo meal updated' });
    }
  );
});

// Delete combo meal
router.delete('/api/combo-meals/:id', (req, res) => {
  db.run(`DELETE FROM combo_meals WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Combo meal not found' });
    emitUpdate('combo-meals:updated', null);
    res.json({ message: 'Combo meal deleted' });
  });
});

// ==================== COURSES API ====================

// Get all courses
router.get('/api/courses', (req, res) => {
  db.all(`SELECT * FROM courses WHERE tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Create course
router.post('/api/courses', (req, res) => {
  const { name, display_order, default_fire_delay_minutes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO courses (name, display_order, default_fire_delay_minutes, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, display_order || 0, default_fire_delay_minutes || 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Course created' });
    }
  );
});

// Update course
router.put('/api/courses/:id', (req, res) => {
  const { name, display_order, default_fire_delay_minutes, is_active } = req.body;

  db.run(`UPDATE courses SET name=?, display_order=?, default_fire_delay_minutes=?, is_active=? WHERE id=? AND tenant_id=?`,
    [name, display_order || 0, default_fire_delay_minutes || 0, is_active !== undefined ? is_active : 1, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Course not found' });
      res.json({ message: 'Course updated' });
    }
  );
});

// Delete course
router.delete('/api/courses/:id', (req, res) => {
  db.run(`DELETE FROM courses WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Course not found' });
    res.json({ message: 'Course deleted' });
  });
});

// Get courses for an order
router.get('/api/orders/:id/courses', (req, res) => {
  db.all(`SELECT oc.*, c.name as course_name, c.display_order as course_display_order
    FROM order_courses oc
    INNER JOIN courses c ON oc.course_id = c.id
    WHERE oc.order_id = ? AND oc.tenant_id = ?
    ORDER BY c.display_order`, [req.params.id, req.tenantId], (err, courses) => {
    if (err) return res.status(500).json({ error: err.message });

    // Get items for each course
    db.all(`SELECT oi.*, mi.name as menu_item_name, c.name as course_name 
      FROM order_items oi
      INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
      LEFT JOIN courses c ON oi.course_id = c.id
      WHERE oi.order_id = ? AND oi.tenant_id = ?`, [req.params.id, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = (courses || []).map(oc => ({
        ...oc,
        items: (items || []).filter(i => i.course_id === oc.course_id)
      }));
      res.json(result);
    });
  });
});

// Fire a course
router.post('/api/orders/:id/courses/:courseId/fire', (req, res) => {
  const { id, courseId } = req.params;
  const { call_type } = req.body || {};
  
  const callTypeStr = call_type || null;
  db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP, call_type = ? WHERE order_id = ? AND course_id = ? AND tenant_id = ?`,
    [callTypeStr, id, courseId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Course not found for this order' });
      
      // Trigger docket routing for this course
      routeAndPrint(parseInt(id), parseInt(courseId));
      
      // Get course name and table info for KDS
      db.get(`SELECT c.name as course_name, o.table_id, o.order_number, rt.table_number
              FROM order_courses oc
              INNER JOIN courses c ON oc.course_id = c.id
              INNER JOIN orders o ON oc.order_id = o.id
              LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
              WHERE oc.order_id = ? AND oc.course_id = ?`, [id, courseId], (err, info) => {
        const fireData = {
          order_id: parseInt(id),
          course_id: parseInt(courseId),
          status: 'fired',
          call_type: callTypeStr,
          course_name: info?.course_name,
          table_number: info?.table_number,
          order_number: info?.order_number
        };
        emitUpdate('order-courses:updated', fireData);
        emitUpdate('course:fired', fireData);
        emitUpdate('orders:updated', null);
      });
      
      res.json({ message: 'Course fired', call_type: callTypeStr });
    }
  );
});

// Update course status
router.put('/api/orders/:id/courses/:courseId/status', (req, res) => {
  const { id, courseId } = req.params;
  const { status } = req.body;
  const validStatuses = ['waiting', 'fired', 'preparing', 'ready', 'served'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  let extraFields = '';
  if (status === 'fired') extraFields = ', fired_at = CURRENT_TIMESTAMP';
  if (status === 'ready') extraFields = ', ready_at = CURRENT_TIMESTAMP';
  if (status === 'served') extraFields = ', served_at = CURRENT_TIMESTAMP';

  db.run(`UPDATE order_courses SET status = ?${extraFields} WHERE order_id = ? AND course_id = ? AND tenant_id = ?`,
    [status, id, courseId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      
      emitUpdate('order-courses:updated', { order_id: parseInt(id), course_id: parseInt(courseId), status });
      emitUpdate('orders:updated', null);

      // Auto-fire next course if current is served
      if (status === 'served') {
        autoFireNextCourse(parseInt(id), parseInt(courseId));
      }

      res.json({ message: 'Course status updated' });
    }
  );
});

// Auto-fire next course after delay
function autoFireNextCourse(orderId, completedCourseId) {
  // Get all courses for this order, find the next waiting one
  db.all(`SELECT oc.*, c.display_order, c.default_fire_delay_minutes 
    FROM order_courses oc 
    INNER JOIN courses c ON oc.course_id = c.id 
    WHERE oc.order_id = ? 
    ORDER BY c.display_order`, [orderId], (err, courses) => {
    if (err || !courses) return;

    const completedIdx = courses.findIndex(c => c.course_id === completedCourseId);
    if (completedIdx === -1) return;

    // Find next waiting course
    const nextCourse = courses.find((c, idx) => idx > completedIdx && c.status === 'waiting');
    if (!nextCourse) return;

    const delay = (nextCourse.auto_fire_delay_minutes || nextCourse.default_fire_delay_minutes || 0) * 60 * 1000;

    if (delay <= 0) {
      // Fire immediately
      db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP WHERE order_id = ? AND course_id = ?`,
        [orderId, nextCourse.course_id], (err) => {
        if (!err) {
          routeAndPrint(orderId, nextCourse.course_id);
          emitUpdate('order-courses:updated', { order_id: orderId, course_id: nextCourse.course_id, status: 'fired' });
          emitUpdate('orders:updated', null);
        }
      });
    } else {
      // Schedule auto-fire
      setTimeout(() => {
        // Check if still waiting (user may have manually fired)
        db.get(`SELECT status FROM order_courses WHERE order_id = ? AND course_id = ?`, [orderId, nextCourse.course_id], (err, row) => {
          if (!err && row && row.status === 'waiting') {
            db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP WHERE order_id = ? AND course_id = ?`,
              [orderId, nextCourse.course_id], (err) => {
              if (!err) {
                routeAndPrint(orderId, nextCourse.course_id);
                emitUpdate('order-courses:updated', { order_id: orderId, course_id: nextCourse.course_id, status: 'fired' });
                emitUpdate('orders:updated', null);
              }
            });
          }
        });
      }, delay);
    }
  });
}
  return router;
};

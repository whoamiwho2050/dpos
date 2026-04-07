/**
 * Announcements API Routes
 * CRUD for platform announcements and tenant notifications
 */
const express = require('express');
const router = express.Router();

module.exports = (db) => {
  const authenticateSuperAdmin = require('../middleware/superAdminAuth');

  // List announcements
  router.get('/api/saas/announcements', authenticateSuperAdmin, (req, res) => {
    const { type, limit = 50 } = req.query;
    let sql = `SELECT a.*, sa.username as created_by_name FROM announcements a LEFT JOIN super_admins sa ON sa.id = a.created_by ORDER BY a.created_at DESC LIMIT ?`;
    const params = [parseInt(limit)];

    if (type) {
      sql = `SELECT a.*, sa.username as created_by_name FROM announcements a LEFT JOIN super_admins sa ON sa.id = a.created_by WHERE a.type = ? ORDER BY a.created_at DESC LIMIT ?`;
      params.unshift(type);
    }

    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  });

  // Create announcement
  router.post('/api/saas/announcements', authenticateSuperAdmin, (req, res) => {
    const { title, body, type = 'info', target_type = 'all', target_filter, scheduled_at, publish_now } = req.body;

    if (!title || !body) {
      return res.status(400).json({ error: 'Title and body are required' });
    }

    const publishedAt = publish_now ? new Date().toISOString() : null;

    db.run(
      `INSERT INTO announcements (title, body, type, target_type, target_filter, scheduled_at, published_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, body, type, target_type, target_filter ? JSON.stringify(target_filter) : null, scheduled_at || null, publishedAt, req.superAdmin?.id],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });

        res.status(201).json({ id: this.lastID, message: 'Announcement created' });
      }
    );
  });

  // Update announcement
  router.put('/api/saas/announcements/:id', authenticateSuperAdmin, (req, res) => {
    const { title, body, type, target_type, target_filter, scheduled_at } = req.body;
    const updates = [];
    const params = [];

    if (title !== undefined) { updates.push('title = ?'); params.push(title); }
    if (body !== undefined) { updates.push('body = ?'); params.push(body); }
    if (type !== undefined) { updates.push('type = ?'); params.push(type); }
    if (target_type !== undefined) { updates.push('target_type = ?'); params.push(target_type); }
    if (target_filter !== undefined) { updates.push('target_filter = ?'); params.push(JSON.stringify(target_filter)); }
    if (scheduled_at !== undefined) { updates.push('scheduled_at = ?'); params.push(scheduled_at); }

    if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(req.params.id);

    db.run(`UPDATE announcements SET ${updates.join(', ')} WHERE id = ?`, params, function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Announcement updated' });
    });
  });

  // Publish announcement
  router.post('/api/saas/announcements/:id/publish', authenticateSuperAdmin, (req, res) => {
    db.run(
      `UPDATE announcements SET published_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [req.params.id],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Announcement published' });
      }
    );
  });

  // Delete announcement
  router.delete('/api/saas/announcements/:id', authenticateSuperAdmin, (req, res) => {
    db.run(`DELETE FROM announcements WHERE id = ?`, [req.params.id], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Announcement deleted' });
    });
  });

  // Send notification to specific tenant
  router.post('/api/saas/tenants/:id/notify', authenticateSuperAdmin, (req, res) => {
    const { title, message, type = 'info' } = req.body;
    if (!title || !message) return res.status(400).json({ error: 'Title and message are required' });

    db.run(
      `INSERT INTO system_alerts (tenant_id, alert_type, severity, title, message, resolved)
       VALUES (?, 'notification', ?, ?, ?, 0)`,
      [req.params.id, type, title, message],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });

        res.status(201).json({ message: 'Notification sent' });
      }
    );
  });

  return router;
};

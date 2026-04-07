/**
 * Invoice routes — supplier AP ingestion + customer invoice generation.
 * Refactored from inline index.js code; extends with bulk upload,
 * item persistence, OCR improvements, approval workflow, and outbound invoicing.
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const Tesseract = require('tesseract.js');
const { extractPdfText } = require('../utils/pdfExtractText');

// ─── Helper functions ─────────────────────────────────────────────────────────

function parseInvoiceText(text) {
  const items = [];
  const lines = text.split('\n').filter((line) => line.trim());
  const itemPatterns = [
    /(.+?)\s+(\d+(?:\.\d+)?)\s+(?:x|X|\*)\s+\$?(\d+(?:\.\d+)?)/, // Name Qty x $Price
    /(.+?)\s+Qty[:\s]+(\d+(?:\.\d+)?)\s+Price[:\s]+\$?(\d+(?:\.\d+)?)/i,
    /(.+?)\s+(\d+(?:\.\d+)?)\s+\$?(\d+(?:\.\d+)?)/, // Name Qty $Price
    /(.+?)\s+(\d+)\s+(\d+\.\d+)/, // Name Qty Price (no $)
    /(.+?)\s+(\d+)\s+\.(\d+)/, // Name Qty .Price (OCR might miss $)
  ];

  let inTableSection = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (
      line.toLowerCase().includes('item') ||
      line.toLowerCase().includes('qty') ||
      line.toLowerCase().includes('quantity') ||
      line.toLowerCase().includes('price')
    ) {
      inTableSection = true;
      continue;
    }
    if (
      line.toLowerCase().includes('total') ||
      line.toLowerCase().includes('subtotal') ||
      line.toLowerCase().includes('tax')
    ) {
      inTableSection = false;
    }
    for (const pattern of itemPatterns) {
      const match = line.match(pattern);
      if (match) {
        const name = match[1].trim();
        const quantity = parseFloat(match[2]) || 1;
        let price = parseFloat(match[3]) || 0;
        if (price < 1 && match[3].startsWith('.')) price = parseFloat('0' + match[3]);
        if (
          !name.toLowerCase().includes('total') &&
          !name.toLowerCase().includes('subtotal') &&
          !name.toLowerCase().includes('tax') &&
          !name.toLowerCase().includes('invoice') &&
          !name.toLowerCase().includes('date') &&
          !name.toLowerCase().includes('item name') &&
          quantity > 0 && quantity < 10000 &&
          name.length > 2
        ) {
          items.push({ name, quantity, price });
        }
        break;
      }
    }
  }
  return items;
}

function matchStockItems(invoiceItems, stockItems) {
  return invoiceItems.map((invItem) => {
    let matched = stockItems.find((s) => s.name.toLowerCase() === invItem.name.toLowerCase());
    let matchMethod = 'exact';
    if (!matched) {
      matched = stockItems.find(
        (s) =>
          invItem.name.toLowerCase().includes(s.name.toLowerCase()) ||
          s.name.toLowerCase().includes(invItem.name.toLowerCase())
      );
      matchMethod = 'partial';
    }
    if (!matched) {
      const invWords = invItem.name.toLowerCase().split(/\s+/);
      matched = stockItems.find((s) => {
        const stockWords = s.name.toLowerCase().split(/\s+/);
        return invWords.some((w) => w.length > 2 && stockWords.includes(w));
      });
      matchMethod = 'fuzzy';
    }

    let priceComparison = null;
    if (matched && invItem.price && matched.cost_per_unit) {
      const invoicePricePerUnit = invItem.price / invItem.quantity;
      const currentCostPerUnit = matched.cost_per_unit;
      const priceDifference = invoicePricePerUnit - currentCostPerUnit;
      const priceChangePercent =
        currentCostPerUnit > 0 ? (priceDifference / currentCostPerUnit) * 100 : 0;
      priceComparison = {
        invoice_price_per_unit: invoicePricePerUnit,
        current_cost_per_unit: currentCostPerUnit,
        price_difference: priceDifference,
        price_change_percent: priceChangePercent,
        is_increase: priceDifference > 0,
      };
    }

    return {
      invoiceItem: invItem,
      stockItem: matched || null,
      matched: !!matched,
      matchMethod: matched ? matchMethod : 'none',
      priceComparison,
    };
  });
}

function extractInvoiceNumber(text) {
  const patterns = [
    /(?:invoice|inv|tax\s+invoice)\s*(?:no|number|#)[:\s]*([A-Z0-9\-\/]{3,20})/i,
    /(?:invoice|inv)[:\s]+([A-Z0-9\-\/]{3,20})/i,
    /#\s*([A-Z0-9\-]{4,20})\b/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return m[1].trim();
  }
  return null;
}

function computeOcrConfidence(text) {
  if (!text || text.length < 10) return 0.1;
  // 1. Length score
  const lengthScore = Math.min(text.length / 500, 1);
  // 2. Digit ratio
  const digits = (text.match(/\d/g) || []).length;
  const ratio = digits / text.length;
  const digitScore = ratio >= 0.02 && ratio <= 0.4 ? 1 : ratio < 0.02 ? 0.3 : 0.5;
  // 3. Line structure
  const nonEmptyLines = text.split('\n').filter((l) => l.trim().length > 0);
  const structuredLines = nonEmptyLines.filter((l) => l.trim().split(/\s+/).length >= 3).length;
  const lineScore = nonEmptyLines.length > 0 ? structuredLines / nonEmptyLines.length : 0;
  // 4. Keyword presence
  const keywords = ['total', 'invoice', 'date', 'qty', 'gst'];
  const keywordScore =
    keywords.filter((k) => text.toLowerCase().includes(k)).length / keywords.length;
  return parseFloat(((lengthScore + digitScore + lineScore + keywordScore) / 4).toFixed(2));
}

function extractTaxLines(text) {
  const subtotalMatch = text.match(
    /(?:subtotal|sub-total|ex(?:cl)?\.?\s*(?:gst|tax))[:\s]*\$?([\d,]+\.?\d*)/i
  );
  const taxMatch = text.match(/(?:gst|tax|vat)[:\s]*\$?([\d,]+\.?\d*)/i);
  const totalMatch = text.match(
    /(?:^|\n)\s*(?:total|amount due|balance due)[:\s]*\$?([\d,]+\.?\d*)/im
  );
  return {
    subtotal: subtotalMatch ? parseFloat(subtotalMatch[1].replace(/,/g, '')) : null,
    tax_amount: taxMatch ? parseFloat(taxMatch[1].replace(/,/g, '')) : null,
    total: totalMatch ? parseFloat(totalMatch[1].replace(/,/g, '')) : null,
  };
}

function saveInvoiceItems(db, invoiceId, tenantId, matchedItems, cb) {
  if (!matchedItems.length) return cb(null);
  const stmt = db.prepare(
    `INSERT INTO invoice_items
       (invoice_id, tenant_id, raw_name, matched_stock_id, quantity, unit_price, line_total, match_method, price_variance_pct, is_price_alert)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  matchedItems.forEach((m) => {
    const unitPrice = m.invoiceItem.quantity > 0 ? m.invoiceItem.price / m.invoiceItem.quantity : 0;
    const lineTotal = m.invoiceItem.price;
    const variancePct = m.priceComparison ? m.priceComparison.price_change_percent : null;
    const isAlert = variancePct !== null && Math.abs(variancePct) > 10 ? 1 : 0;
    stmt.run([
      invoiceId, tenantId, m.invoiceItem.name, m.stockItem ? m.stockItem.id : null,
      m.invoiceItem.quantity, unitPrice, lineTotal, m.matchMethod || 'none', variancePct, isAlert,
    ]);
  });
  stmt.finalize(cb);
}

function checkApprovalRequired(db, tenantId, amount, cb) {
  db.get(
    `SELECT value FROM restaurant_settings WHERE key = 'invoice_approval_threshold' AND tenant_id = ?`,
    [tenantId],
    (err, row) => {
      if (err || !row || !row.value) return cb(false);
      const threshold = parseFloat(row.value);
      cb(!isNaN(threshold) && amount > threshold);
    }
  );
}

function generateInvoiceNumber(db, tenantId, cb) {
  db.get(
    `SELECT COUNT(*) AS cnt FROM customer_invoices WHERE tenant_id = ?`,
    [tenantId],
    (err, row) => {
      const seq = (row ? row.cnt : 0) + 1;
      const year = new Date().getFullYear();
      cb(null, `INV-${year}-${String(seq).padStart(4, '0')}`);
    }
  );
}

function buildInvoicePdf(invoice, items, settings) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const restaurantName = settings.restaurant_name || 'Restaurant';
    const restaurantAddress = settings.address || '';
    const restaurantPhone = settings.phone || '';

    // Header
    doc.fontSize(22).font('Helvetica-Bold').text(restaurantName, 50, 50);
    doc.fontSize(10).font('Helvetica').fillColor('#555');
    if (restaurantAddress) doc.text(restaurantAddress);
    if (restaurantPhone) doc.text(`Phone: ${restaurantPhone}`);

    // Invoice label
    doc.moveDown(1);
    doc.fontSize(18).font('Helvetica-Bold').fillColor('#000').text('TAX INVOICE', { align: 'right' });

    // Meta grid
    doc.fontSize(10).font('Helvetica');
    const metaY = doc.y + 10;
    doc.text(`Invoice #: ${invoice.invoice_number}`, 50, metaY);
    doc.text(`Issue Date: ${invoice.issue_date}`, 50);
    if (invoice.due_date) doc.text(`Due Date: ${invoice.due_date}`);

    // Customer
    doc.moveDown(1);
    doc.font('Helvetica-Bold').text('Bill To:');
    doc.font('Helvetica').text(invoice.customer_name);
    if (invoice.customer_address) doc.text(invoice.customer_address);
    if (invoice.customer_email) doc.text(invoice.customer_email);

    // Items table header
    doc.moveDown(1.5);
    const tableTop = doc.y;
    doc.font('Helvetica-Bold');
    doc.text('Description', 50, tableTop, { width: 250 });
    doc.text('Qty', 300, tableTop, { width: 60, align: 'right' });
    doc.text('Unit Price', 360, tableTop, { width: 80, align: 'right' });
    doc.text('Total', 440, tableTop, { width: 80, align: 'right' });
    doc.moveTo(50, doc.y + 4).lineTo(540, doc.y + 4).stroke();

    // Items
    doc.font('Helvetica');
    items.forEach((item) => {
      const y = doc.y + 8;
      doc.text(item.description, 50, y, { width: 250 });
      doc.text(String(item.quantity), 300, y, { width: 60, align: 'right' });
      doc.text(`$${Number(item.unit_price).toFixed(2)}`, 360, y, { width: 80, align: 'right' });
      doc.text(`$${Number(item.line_total).toFixed(2)}`, 440, y, { width: 80, align: 'right' });
    });

    // Totals
    doc.moveDown(1);
    doc.moveTo(360, doc.y).lineTo(540, doc.y).stroke();
    doc.moveDown(0.5);
    const totY = doc.y;
    doc.font('Helvetica').text('Subtotal', 360, totY, { width: 80 });
    doc.text(`$${Number(invoice.subtotal || 0).toFixed(2)}`, 440, totY, { width: 80, align: 'right' });
    doc.moveDown(0.5);
    doc.text(`GST (${invoice.tax_rate || 10}%)`, 360, doc.y, { width: 80 });
    doc.text(`$${Number(invoice.tax_amount || 0).toFixed(2)}`, 440, doc.y, { width: 80, align: 'right' });
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').text('TOTAL DUE', 360, doc.y, { width: 80 });
    doc.text(`$${Number(invoice.total_amount || 0).toFixed(2)}`, 440, doc.y, { width: 80, align: 'right' });

    // Notes
    if (invoice.notes) {
      doc.moveDown(2);
      doc.font('Helvetica-Bold').text('Notes:');
      doc.font('Helvetica').text(invoice.notes);
    }

    // Footer
    doc.fontSize(9).fillColor('#888').text('Thank you for your business.', 50, 780, { align: 'center' });

    doc.end();
  });
}

// ─── Route factory ────────────────────────────────────────────────────────────

module.exports = function invoiceRoutes(db, { authenticateToken, requirePermission, emitUpdate, upload, getNotificationService }) {
  const router = express.Router();

  // Pass through public/saas/super-admin routes — they are handled by other routers
  router.use((req, res, next) => {
    if (req.path.startsWith('/api/public/') || req.path.startsWith('/api/saas/') || req.path.startsWith('/api/super-admin/')) {
      return next('router');
    }
    next();
  });

  // All invoice routes require auth + tenant
  router.use(authenticateToken);

  // ── Supplier invoices ──────────────────────────────────────────────────────

  // POST /api/invoices/upload  (bulk — up to 10 files)
  router.post(
    '/api/invoices/upload',
    requirePermission('invoices.access'),
    upload.array('invoices', 10),
    async (req, res) => {
      const files = req.files;
      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'No files uploaded' });
      }

      const supplierId = req.body.supplier_id ? parseInt(req.body.supplier_id) : null;
      const tenantId = req.tenantId;

      // Load stock items once for all files
      db.all(`SELECT * FROM stock WHERE tenant_id = ? ORDER BY name`, [tenantId], async (err, stockItems) => {
        if (err) return res.status(500).json({ error: err.message });

        const results = [];

        async function processFile(file) {
          const filePath = file.path;
          const fileExt = path.extname(file.originalname).toLowerCase();
          let text = '';

          try {
            if (fileExt === '.pdf') {
              const dataBuffer = fs.readFileSync(filePath);
              text = await extractPdfText(dataBuffer);
            } else {
              const { data: { text: ocrText } } = await Tesseract.recognize(filePath, 'eng', { logger: () => {} });
              text = ocrText;
            }
          } catch (e) {
            fs.unlinkSync(filePath);
            return { error: `Failed to process ${file.originalname}: ${e.message}`, filename: file.originalname };
          }

          const invoiceItems = parseInvoiceText(text);
          const matchedItems = matchStockItems(invoiceItems, stockItems);
          const invoiceNumber = extractInvoiceNumber(text);
          const taxLines = extractTaxLines(text);
          const amountMatch = text.match(/(?:total|amount|sum)[\s:]*\$?[\s]*([\d,]+\.?\d*)/i);
          const dateMatch = text.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
          const extractedAmount = taxLines.total || (amountMatch ? parseFloat(amountMatch[1].replace(/,/g, '')) : null);
          const extractedDate = dateMatch ? dateMatch[1] : null;
          const ocrConfidence = fileExt === '.pdf' ? null : computeOcrConfidence(text);

          const validationErrors = [];
          if (!extractedAmount || extractedAmount <= 0) validationErrors.push('Invalid or missing invoice amount');
          if (matchedItems.length === 0) validationErrors.push('No items found in invoice');
          if (matchedItems.filter((m) => m.matched).length === 0) validationErrors.push('No items matched to stock');
          const validationStatus = validationErrors.length > 0 ? 'failed' : 'passed';

          return new Promise((resolve) => {
            // Check duplicate by invoice_number first, then by amount+date
            const checkDuplicate = (cb) => {
              if (invoiceNumber && supplierId) {
                return db.get(
                  `SELECT id FROM invoices WHERE tenant_id=? AND supplier_id=? AND invoice_number=? AND status!='rejected' LIMIT 1`,
                  [tenantId, supplierId, invoiceNumber],
                  (e, row) => cb(row)
                );
              }
              if (!extractedAmount || !supplierId) return cb(null);
              const dateRange = extractedDate
                ? `AND DATE(processed_at) BETWEEN DATE(?, '-7 days') AND DATE(?, '+7 days')`
                : `AND DATE(processed_at) >= DATE('now', '-7 days')`;
              const params = extractedDate
                ? [supplierId, extractedAmount, extractedDate, extractedDate, tenantId]
                : [supplierId, extractedAmount, tenantId];
              db.get(
                `SELECT id FROM invoices WHERE supplier_id=? AND ABS(total_amount-?)<0.01 ${dateRange} AND status!='rejected' AND tenant_id=? LIMIT 1`,
                params,
                (e, row) => cb(row)
              );
            };

            checkDuplicate((duplicate) => {
              checkApprovalRequired(db, tenantId, extractedAmount || 0, (needsApproval) => {
                const approvalStatus = needsApproval ? 'pending_approval' : 'not_required';
                db.run(
                  `INSERT INTO invoices
                     (tenant_id, filename, original_name, file_path, ocr_text, ocr_confidence,
                      processed_at, status, supplier_id, total_amount, invoice_date,
                      is_duplicate, duplicate_of, validation_status, validation_errors,
                      invoice_number, invoice_number_raw, subtotal, tax_amount, approval_status)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                  [
                    tenantId, file.filename, file.originalname, filePath, text, ocrConfidence,
                    new Date().toISOString(), 'pending', supplierId, extractedAmount, extractedDate,
                    duplicate ? 1 : 0, duplicate ? duplicate.id : null,
                    validationStatus, validationErrors.length ? JSON.stringify(validationErrors) : null,
                    invoiceNumber, invoiceNumber, taxLines.subtotal, taxLines.tax_amount, approvalStatus,
                  ],
                  function (e2) {
                    if (e2) return resolve({ error: e2.message, filename: file.originalname });
                    const invoiceId = this.lastID;
                    saveInvoiceItems(db, invoiceId, tenantId, matchedItems, () => {
                      resolve({
                        invoiceId, filename: file.originalname, text, items: matchedItems,
                        extractedAmount, extractedDate, invoiceNumber, ocrConfidence,
                        isDuplicate: !!duplicate, duplicateOf: duplicate ? duplicate.id : null,
                        validationStatus, validationErrors, approvalStatus,
                        subtotal: taxLines.subtotal, tax_amount: taxLines.tax_amount,
                        message: duplicate
                          ? 'Possible duplicate — review carefully.'
                          : needsApproval
                          ? 'Invoice requires manager approval before confirming.'
                          : 'Invoice processed. Review and confirm to update inventory.',
                      });
                    });
                  }
                );
              });
            });
          });
        }

        // Process files sequentially (OCR is CPU-bound)
        for (const file of files) {
          results.push(await processFile(file));
        }
        res.json({ results });
      });
    }
  );

  // GET /api/invoices
  router.get('/api/invoices', requirePermission('invoices.access'), (req, res) => {
    const { status, startDate, endDate, supplierId, invoiceNumber, approvalStatus, limit = 100 } = req.query;
    let query = `SELECT id, filename, original_name, processed_at, status, supplier_id,
                        total_amount, invoice_number, approval_status, validation_status
                 FROM invoices WHERE tenant_id = ?`;
    const params = [req.tenantId];
    if (status) { query += ` AND status = ?`; params.push(status); }
    if (supplierId) { query += ` AND supplier_id = ?`; params.push(supplierId); }
    if (approvalStatus) { query += ` AND approval_status = ?`; params.push(approvalStatus); }
    if (invoiceNumber) { query += ` AND invoice_number LIKE ?`; params.push(`%${invoiceNumber}%`); }
    if (startDate) { query += ` AND DATE(processed_at) >= ?`; params.push(startDate); }
    if (endDate) { query += ` AND DATE(processed_at) <= ?`; params.push(endDate); }
    query += ` ORDER BY processed_at DESC LIMIT ?`;
    params.push(parseInt(limit));
    db.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  // GET /api/invoices/:id  — includes persisted line items
  router.get('/api/invoices/:id', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`,
      [req.params.id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        db.all(
          `SELECT ii.*, s.name AS stock_name, s.unit AS stock_unit
           FROM invoice_items ii
           LEFT JOIN stock s ON s.id = ii.matched_stock_id
           WHERE ii.invoice_id = ? AND ii.tenant_id = ?
           ORDER BY ii.id`,
          [inv.id, req.tenantId],
          (e2, items) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json({ ...inv, items: items || [] });
          }
        );
      }
    );
  });

  // GET /api/invoices/:id/download
  router.get('/api/invoices/:id/download', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT file_path, original_name FROM invoices WHERE id = ? AND tenant_id = ?`,
      [req.params.id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv || !inv.file_path) return res.status(404).json({ error: 'Invoice file not found' });
        if (!fs.existsSync(inv.file_path)) return res.status(404).json({ error: 'File no longer exists on server' });
        res.download(inv.file_path, inv.original_name || inv.file_path);
      }
    );
  });

  // PUT /api/invoices/:id/items  — amend line items; reverses confirmed stock if needed
  router.put('/api/invoices/:id/items', requirePermission('invoices.access'), (req, res) => {
    const id = parseInt(req.params.id);
    const { items, amendment_notes } = req.body;
    if (!Array.isArray(items)) return res.status(400).json({ error: 'items array required' });

    db.get(
      `SELECT id, status, tenant_id FROM invoices WHERE id = ? AND tenant_id = ?`,
      [id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });

        const wasConfirmed = inv.status === 'confirmed';

        db.serialize(() => {
          // Update each item
          items.forEach(({ id: itemId, quantity, matched_stock_id, unit_price }) => {
            const qty = parseFloat(quantity) || 1;
            const up = parseFloat(unit_price) || 0;
            db.run(
              `UPDATE invoice_items SET quantity=?, matched_stock_id=?, unit_price=?, line_total=?
               WHERE id=? AND invoice_id=? AND tenant_id=?`,
              [qty, matched_stock_id || null, up, qty * up, itemId, id, req.tenantId]
            );
          });

          // If was confirmed, reverse stock transactions
          if (wasConfirmed) {
            db.all(
              `SELECT * FROM stock_transactions WHERE reference_id=? AND transaction_type='invoice'`,
              [String(id)],
              (e2, txns) => {
                if (!e2 && txns) {
                  txns.forEach((tx) => {
                    db.run(
                      `UPDATE stock SET quantity = quantity - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
                      [tx.quantity_change, tx.stock_id, req.tenantId]
                    );
                  });
                  db.run(`DELETE FROM stock_transactions WHERE reference_id=? AND transaction_type='invoice'`, [String(id)]);
                }
              }
            );
          }

          // Reset invoice to pending
          db.run(
            `UPDATE invoices SET status='pending', amended_at=CURRENT_TIMESTAMP, amended_by=?, amendment_notes=?
             WHERE id=? AND tenant_id=?`,
            [req.user.id, amendment_notes || null, id, req.tenantId],
            (e3) => {
              if (e3) return res.status(500).json({ error: e3.message });
              res.json({ message: 'Items updated. Invoice reset to pending for re-confirmation.' });
            }
          );
        });
      }
    );
  });

  // POST /api/invoices/:id/confirm  — reads items from DB (not request body)
  router.post('/api/invoices/:id/confirm', requirePermission('invoices.access'), (req, res) => {
    const invoiceId = req.params.id;
    db.get(
      `SELECT id, approval_status FROM invoices WHERE id=? AND tenant_id=?`,
      [invoiceId, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        if (inv.approval_status === 'pending_approval') {
          return res.status(403).json({ error: 'Invoice requires manager approval before confirming.' });
        }

        db.all(
          `SELECT * FROM invoice_items WHERE invoice_id=? AND tenant_id=? AND matched_stock_id IS NOT NULL`,
          [invoiceId, req.tenantId],
          (e2, items) => {
            if (e2) return res.status(500).json({ error: e2.message });
            if (!items || items.length === 0) {
              return res.status(400).json({ error: 'No matched items to confirm. Link items to stock first.' });
            }
            db.run(
              `UPDATE invoices SET status='confirmed' WHERE id=? AND tenant_id=?`,
              [invoiceId, req.tenantId]
            );
            items.forEach(({ matched_stock_id: stockId, quantity }) => {
              if (!stockId || quantity <= 0) return;
              db.get(
                `SELECT quantity, cost_per_unit FROM stock WHERE id=? AND tenant_id=?`,
                [stockId, req.tenantId],
                (e3, current) => {
                  if (e3 || !current) return;
                  const qBefore = current.quantity;
                  const qAfter = qBefore + quantity;
                  db.run(
                    `UPDATE stock SET quantity=quantity+?, last_restocked=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
                    [quantity, stockId, req.tenantId],
                    () => {
                      db.run(
                        `INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id)
                         VALUES (?,?,?,?,?,?,?,?,?)`,
                        [stockId, quantity, qBefore, qAfter, 'invoice', String(invoiceId), current.cost_per_unit || 0, 'Restocked from invoice', req.tenantId]
                      );
                      db.get(`SELECT * FROM stock WHERE id=?`, [stockId], (e4, si) => {
                        if (!e4 && si) {
                          emitUpdate('stock:restocked', si);
                          emitUpdate('stock:updated', si);
                          emitUpdate('stock:list-updated', null);
                        }
                      });
                    }
                  );
                }
              );
            });
            res.json({ message: 'Inventory updated successfully from invoice', confirmed_items: items.length });
          }
        );
      }
    );
  });

  // PUT /api/invoices/:id/status
  router.put('/api/invoices/:id/status', requirePermission('invoices.access'), (req, res) => {
    const { status } = req.body;
    if (!['pending', 'confirmed', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    db.run(
      `UPDATE invoices SET status=? WHERE id=? AND tenant_id=?`,
      [status, req.params.id, req.tenantId],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
        res.json({ message: 'Status updated' });
      }
    );
  });

  // DELETE /api/invoices/:id
  router.delete('/api/invoices/:id', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT file_path FROM invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        db.run(`DELETE FROM invoices WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (e2) => {
          if (e2) return res.status(500).json({ error: e2.message });
          if (inv.file_path && fs.existsSync(inv.file_path)) {
            try { fs.unlinkSync(inv.file_path); } catch {}
          }
          res.json({ message: 'Invoice deleted' });
        });
      }
    );
  });

  // POST /api/invoices/:id/approve  — manager approval
  router.post('/api/invoices/:id/approve', requirePermission('invoices.approve'), (req, res) => {
    const { notes } = req.body;
    db.get(
      `SELECT id, approval_status FROM invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        db.run(
          `UPDATE invoices SET approval_status='approved', approved_by=?, approved_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
          [req.user.id, inv.id, req.tenantId]
        );
        db.run(
          `INSERT INTO invoice_approvals (invoice_id, tenant_id, requested_by, reviewed_by, status, notes, reviewed_at)
           VALUES (?, ?, ?, ?, 'approved', ?, CURRENT_TIMESTAMP)`,
          [inv.id, req.tenantId, req.user.id, req.user.id, notes || null],
          (e2) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json({ message: 'Invoice approved. You can now confirm it to update inventory.' });
          }
        );
      }
    );
  });

  // POST /api/invoices/:id/reject-approval
  router.post('/api/invoices/:id/reject-approval', requirePermission('invoices.approve'), (req, res) => {
    const { notes } = req.body;
    db.get(
      `SELECT id FROM invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, inv) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        db.run(
          `UPDATE invoices SET approval_status='rejected', status='rejected' WHERE id=? AND tenant_id=?`,
          [inv.id, req.tenantId]
        );
        db.run(
          `INSERT INTO invoice_approvals (invoice_id, tenant_id, requested_by, reviewed_by, status, notes, reviewed_at)
           VALUES (?, ?, ?, ?, 'rejected', ?, CURRENT_TIMESTAMP)`,
          [inv.id, req.tenantId, req.user.id, req.user.id, notes || null],
          (e2) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json({ message: 'Invoice rejected.' });
          }
        );
      }
    );
  });

  // ── Customer Invoices ──────────────────────────────────────────────────────

  // POST /api/customer-invoices
  router.post('/api/customer-invoices', requirePermission('invoices.access'), (req, res) => {
    const { customer_id, customer_name, customer_email, customer_address, issue_date, due_date, tax_rate, notes, items } = req.body;
    if (!customer_name || !issue_date) return res.status(400).json({ error: 'customer_name and issue_date are required' });
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items array required' });

    const taxR = parseFloat(tax_rate) || 10;
    const subtotal = items.reduce((s, i) => s + (parseFloat(i.quantity) || 1) * (parseFloat(i.unit_price) || 0), 0);
    const taxAmount = subtotal * (taxR / 100);
    const total = subtotal + taxAmount;

    generateInvoiceNumber(db, req.tenantId, (err, invNumber) => {
      if (err) return res.status(500).json({ error: err.message });
      db.run(
        `INSERT INTO customer_invoices
           (tenant_id, invoice_number, customer_id, customer_name, customer_email, customer_address,
            issue_date, due_date, status, subtotal, tax_amount, tax_rate, total_amount, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          req.tenantId, invNumber, customer_id || null, customer_name, customer_email || null,
          customer_address || null, issue_date, due_date || null, 'draft',
          subtotal, taxAmount, taxR, total, notes || null,
        ],
        function (e2) {
          if (e2) return res.status(500).json({ error: e2.message });
          const ciId = this.lastID;
          const stmt = db.prepare(
            `INSERT INTO customer_invoice_items (customer_invoice_id, tenant_id, description, quantity, unit_price, line_total)
             VALUES (?,?,?,?,?,?)`
          );
          items.forEach((item) => {
            const qty = parseFloat(item.quantity) || 1;
            const up = parseFloat(item.unit_price) || 0;
            stmt.run([ciId, req.tenantId, item.description, qty, up, qty * up]);
          });
          stmt.finalize(() => {
            res.status(201).json({ id: ciId, invoice_number: invNumber, total_amount: total });
          });
        }
      );
    });
  });

  // GET /api/customer-invoices
  router.get('/api/customer-invoices', requirePermission('invoices.access'), (req, res) => {
    const { status, startDate, endDate, customer } = req.query;
    let query = `SELECT ci.*, c.name AS customer_db_name
                 FROM customer_invoices ci
                 LEFT JOIN customers c ON c.id = ci.customer_id
                 WHERE ci.tenant_id = ?`;
    const params = [req.tenantId];
    if (status) { query += ` AND ci.status = ?`; params.push(status); }
    if (startDate) { query += ` AND DATE(ci.issue_date) >= ?`; params.push(startDate); }
    if (endDate) { query += ` AND DATE(ci.issue_date) <= ?`; params.push(endDate); }
    if (customer) { query += ` AND ci.customer_name LIKE ?`; params.push(`%${customer}%`); }
    query += ` ORDER BY ci.created_at DESC LIMIT 200`;
    db.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  });

  // GET /api/customer-invoices/:id
  router.get('/api/customer-invoices/:id', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT * FROM customer_invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, ci) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!ci) return res.status(404).json({ error: 'Invoice not found' });
        db.all(
          `SELECT * FROM customer_invoice_items WHERE customer_invoice_id=? ORDER BY id`,
          [ci.id],
          (e2, items) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json({ ...ci, items: items || [] });
          }
        );
      }
    );
  });

  // PUT /api/customer-invoices/:id
  router.put('/api/customer-invoices/:id', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT id, status FROM customer_invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, ci) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!ci) return res.status(404).json({ error: 'Invoice not found' });
        if (ci.status !== 'draft') return res.status(400).json({ error: 'Only draft invoices can be edited' });

        const { customer_name, customer_email, customer_address, issue_date, due_date, tax_rate, notes, items } = req.body;
        const taxR = parseFloat(tax_rate) || 10;
        const subtotal = (items || []).reduce((s, i) => s + (parseFloat(i.quantity) || 1) * (parseFloat(i.unit_price) || 0), 0);
        const taxAmount = subtotal * (taxR / 100);
        const total = subtotal + taxAmount;

        db.run(
          `UPDATE customer_invoices SET customer_name=COALESCE(?,customer_name), customer_email=COALESCE(?,customer_email),
           customer_address=COALESCE(?,customer_address), issue_date=COALESCE(?,issue_date), due_date=COALESCE(?,due_date),
           tax_rate=?, subtotal=?, tax_amount=?, total_amount=?, notes=COALESCE(?,notes), updated_at=CURRENT_TIMESTAMP
           WHERE id=? AND tenant_id=?`,
          [customer_name||null, customer_email||null, customer_address||null, issue_date||null, due_date||null,
           taxR, subtotal, taxAmount, total, notes||null, ci.id, req.tenantId],
          (e2) => {
            if (e2) return res.status(500).json({ error: e2.message });
            if (items) {
              db.run(`DELETE FROM customer_invoice_items WHERE customer_invoice_id=?`, [ci.id], () => {
                const stmt = db.prepare(
                  `INSERT INTO customer_invoice_items (customer_invoice_id, tenant_id, description, quantity, unit_price, line_total)
                   VALUES (?,?,?,?,?,?)`
                );
                items.forEach((item) => {
                  const qty = parseFloat(item.quantity) || 1;
                  const up = parseFloat(item.unit_price) || 0;
                  stmt.run([ci.id, req.tenantId, item.description, qty, up, qty * up]);
                });
                stmt.finalize(() => res.json({ message: 'Invoice updated', total_amount: total }));
              });
            } else {
              res.json({ message: 'Invoice updated', total_amount: total });
            }
          }
        );
      }
    );
  });

  // DELETE /api/customer-invoices/:id  (draft only)
  router.delete('/api/customer-invoices/:id', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT id, status, pdf_path FROM customer_invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, ci) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!ci) return res.status(404).json({ error: 'Invoice not found' });
        if (ci.status !== 'draft') return res.status(400).json({ error: 'Only draft invoices can be deleted' });
        db.run(`DELETE FROM customer_invoices WHERE id=? AND tenant_id=?`, [ci.id, req.tenantId], (e2) => {
          if (e2) return res.status(500).json({ error: e2.message });
          if (ci.pdf_path && fs.existsSync(ci.pdf_path)) {
            try { fs.unlinkSync(ci.pdf_path); } catch {}
          }
          res.json({ message: 'Invoice deleted' });
        });
      }
    );
  });

  // POST /api/customer-invoices/:id/send  — generate PDF + email
  router.post('/api/customer-invoices/:id/send', requirePermission('invoices.access'), async (req, res) => {
    db.get(
      `SELECT * FROM customer_invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      async (err, ci) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!ci) return res.status(404).json({ error: 'Invoice not found' });
        if (!ci.customer_email) return res.status(400).json({ error: 'Customer email required to send invoice' });

        db.all(`SELECT * FROM customer_invoice_items WHERE customer_invoice_id=? ORDER BY id`, [ci.id], async (e2, items) => {
          if (e2) return res.status(500).json({ error: e2.message });
          db.all(
            `SELECT key, value FROM restaurant_settings WHERE tenant_id=?`,
            [req.tenantId],
            async (e3, settingRows) => {
              if (e3) return res.status(500).json({ error: e3.message });
              const settings = {};
              (settingRows || []).forEach((r) => { settings[r.key] = r.value; });

              try {
                const pdfBuffer = await buildInvoicePdf(ci, items || [], settings);
                const pdfDir = path.join(__dirname, '../uploads/customer-invoices');
                if (!fs.existsSync(pdfDir)) fs.mkdirSync(pdfDir, { recursive: true });
                const pdfPath = path.join(pdfDir, `inv-${ci.id}.pdf`);
                fs.writeFileSync(pdfPath, pdfBuffer);

                db.run(
                  `UPDATE customer_invoices SET status='sent', sent_at=CURRENT_TIMESTAMP, pdf_path=? WHERE id=? AND tenant_id=?`,
                  [pdfPath, ci.id, req.tenantId]
                );

                const ns = getNotificationService ? getNotificationService() : null;
                if (ns) {
                  await ns.sendEmail(
                    ci.customer_email,
                    `Invoice ${ci.invoice_number} from ${settings.restaurant_name || 'Restaurant'}`,
                    `<p>Dear ${ci.customer_name},</p><p>Please find your invoice attached.</p><p>Amount due: <strong>$${Number(ci.total_amount).toFixed(2)}</strong></p><p>Due date: ${ci.due_date || 'Upon receipt'}</p><p>Thank you for your business!</p>`,
                    [{ filename: `${ci.invoice_number}.pdf`, path: pdfPath }]
                  );
                }

                res.json({ message: 'Invoice sent successfully', invoice_number: ci.invoice_number });
              } catch (e4) {
                res.status(500).json({ error: 'Failed to generate/send invoice: ' + e4.message });
              }
            }
          );
        });
      }
    );
  });

  // PUT /api/customer-invoices/:id/status
  router.put('/api/customer-invoices/:id/status', requirePermission('invoices.access'), (req, res) => {
    const { status } = req.body;
    if (!['paid', 'cancelled', 'overdue', 'viewed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const extra = status === 'paid' ? `, paid_at=CURRENT_TIMESTAMP` : status === 'viewed' ? `, viewed_at=CURRENT_TIMESTAMP` : '';
    db.run(
      `UPDATE customer_invoices SET status=?${extra} WHERE id=? AND tenant_id=?`,
      [status, req.params.id, req.tenantId],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
        res.json({ message: 'Status updated' });
      }
    );
  });

  // GET /api/customer-invoices/:id/pdf
  router.get('/api/customer-invoices/:id/pdf', requirePermission('invoices.access'), (req, res) => {
    db.get(
      `SELECT invoice_number, pdf_path FROM customer_invoices WHERE id=? AND tenant_id=?`,
      [req.params.id, req.tenantId],
      (err, ci) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!ci) return res.status(404).json({ error: 'Invoice not found' });
        if (!ci.pdf_path || !fs.existsSync(ci.pdf_path)) {
          return res.status(404).json({ error: 'PDF not yet generated. Send the invoice first.' });
        }
        res.download(ci.pdf_path, `${ci.invoice_number}.pdf`);
      }
    );
  });

  return router;
};

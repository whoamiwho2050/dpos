'use strict';

const fs = require('fs');
const path = require('path');
const Tesseract = require('tesseract.js');
const { extractPdfText } = require('../utils/pdfExtractText');

/** Minimum non-whitespace characters to treat a PDF as text-based (below → likely scanned). */
const MIN_PDF_TEXT_CHARS = 40;

const MAX_PRICE = 99999;

function normalizePrice(str) {
  if (str == null) return null;
  let s = String(str).trim().replace(/O/gi, '0');
  // European-style decimal: 12,50
  if (/^\d{1,4},\d{2}$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  s = s.replace(/[^\d.]/g, '');
  const parts = s.split('.');
  if (parts.length > 2) {
    s = parts[0] + '.' + parts.slice(1).join('');
  }
  const n = parseFloat(s);
  if (Number.isNaN(n) || n < 0 || n > MAX_PRICE) return null;
  return Math.round(n * 100) / 100;
}

/** Strip noise from OCR / PDF around dish names */
function cleanDishName(name) {
  return String(name)
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—•·\*]+/, '')
    .replace(/[\$£€]\s*$/g, '')
    .trim();
}

const MIN_MENU_PRICE = 0.25;
const MAX_MENU_PRICE = 999;

const MAX_DESCRIPTION_LEN = 500;

/** Allowed course_type values (aligned with MenuManagement COURSE_TYPES). */
const SECTION_COURSE_RULES = [
  [/appetizer|appetiser|starter|starters|mezze|meze|tapas|antipasti|antipasto|small plates/i, 'appetizer'],
  [/soup|chowder|bisque|broth|pho|ramen/i, 'soup'],
  [/salad/i, 'salad'],
  [/first course|primi|primo|pasta course|risotto course/i, 'first_course'],
  [/second course|secondi|secondo/i, 'second_course'],
  [/main|mains|entree|entrees|entrée|grill|steak|seafood|from the wok|burgers|pizza|pasta\b/i, 'main'],
  [/dessert|desserts|sweet|sweets|cake|pudding|gelato|pastries/i, 'dessert'],
  [/beverage|beverages|drink|drinks|wine|beer|cocktail|coffee|tea|juice|soft drink|bar\b|liquor|spirits/i, 'beverage'],
  [/side|sides|accompaniment|extras/i, 'side'],
];

/**
 * Infer POS course_type from a section header line (e.g. APPETIZERS, Main Courses).
 * @param {string | null} sectionHint
 * @returns {string | null}
 */
function inferCourseTypeFromSection(sectionHint) {
  if (!sectionHint || typeof sectionHint !== 'string') return null;
  const h = sectionHint.trim();
  if (!h) return null;
  for (const [re, courseType] of SECTION_COURSE_RULES) {
    if (re.test(h)) return courseType;
  }
  return null;
}

/**
 * Fuzzy-match section hint to tenant menu_categories.
 * @param {string | null} hint
 * @param {Array<{ id: number, name: string }>} categories
 * @returns {{ category_id: number | null, category: string | null }}
 */
function matchCategoryHintToCategory(hint, categories) {
  const list = categories || [];
  if (!hint || !String(hint).trim()) {
    return { category_id: null, category: null };
  }
  const raw = String(hint).trim();
  const h = raw.toLowerCase();

  let matched = list.find((c) => c.name && c.name.toLowerCase() === h);
  if (!matched) {
    matched = list.find(
      (c) =>
        c.name &&
        (h.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(h))
    );
  }
  if (!matched) {
    const hw = h.split(/\s+/).filter((w) => w.length > 2);
    matched = list.find((c) => {
      if (!c.name) return false;
      const cw = c.name.toLowerCase().split(/\s+/);
      return hw.some((w) => cw.includes(w));
    });
  }
  if (matched) {
    return { category_id: matched.id, category: matched.name };
  }
  return { category_id: null, category: raw };
}

/**
 * Parse one line into { name, price, description? } or null.
 * Uses end-anchored price + greedy name so "Spring Rolls $6.50" keeps full name (not just "Spring").
 */
function parseLineIntoItem(line) {
  const t = line.trim();
  if (t.length < 3) return null;

  if (/^(total|subtotal|tax|gst|vat|gratuity|amount\s*due|balance)/i.test(t)) return null;
  if (/^\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}$/.test(t)) return null;

  // "Name — description here $12" / "Name - subtitle $8"
  let m = t.match(/^(.+?)\s*[–—\-]\s*(.+?)\s+(?:[\$£€]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*$/);
  if (m) {
    const name = cleanDishName(m[1]);
    const description = m[2].trim().substring(0, MAX_DESCRIPTION_LEN);
    const priceStr = m[3];
    if (/^(19|20)\d{2}$/.test(priceStr)) return null;
    const price = normalizePrice(priceStr);
    if (name.length >= 2 && price != null && price >= MIN_MENU_PRICE && price <= MAX_MENU_PRICE) {
      return { name, price, description };
    }
  }

  // Dot / dash leaders: "Dish name .... $12.00" or "Name --- 8.99"
  m = t.match(/^(.+)\s*(?:\.{2,}|[-–—]{2,})\s*(?:[\$£€]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*$/i);
  if (m) {
    const name = cleanDishName(m[1]);
    const price = normalizePrice(m[2]);
    if (name.length >= 2 && price != null && price >= MIN_MENU_PRICE && price <= MAX_MENU_PRICE) {
      return { name, price };
    }
  }

  // Column separators (OCR tables)
  m = t.match(/^(.+)\s*[|│]\s*(?:[\$£€]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*$/);
  if (m) {
    const name = cleanDishName(m[1]);
    const price = normalizePrice(m[2]);
    if (name.length >= 2 && price != null && price >= MIN_MENU_PRICE && price <= MAX_MENU_PRICE) {
      return { name, price };
    }
  }

  // Greedy name + trailing price (critical: .+ not .+? so multi-word names work)
  m = t.match(/^(.+)\s+(?:[\$£€]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*$/);
  if (m) {
    const rawName = m[1];
    const priceStr = m[2];
    // Avoid years / IDs at end mistaken for price (e.g. "Est. 1998")
    if (/^(19|20)\d{2}$/.test(priceStr)) return null;
    const name = cleanDishName(rawName);
    const price = normalizePrice(priceStr);
    if (name.length < 2 || price == null) return null;
    if (price < MIN_MENU_PRICE || price > MAX_MENU_PRICE) return null;
    // Single digit "price" more likely a list marker — allow only if name is long enough
    if (price < 1 && String(priceStr).length <= 1 && name.split(/\s+/).length < 2) return null;
    const lw = name.toLowerCase();
    if (['item', 'description', 'price', 'amount', 'qty', 'quantity', 'menu', 'name'].includes(lw)) return null;
    return { name, price, description: undefined };
  }

  return null;
}

/**
 * Heuristic extraction of dish lines (name + price) from OCR or PDF text.
 * @param {string} text
 * @returns {Array<{ name: string, price: number, categoryHint: string | null }>}
 */
function parseMenuText(text) {
  const items = [];
  // Normalize weird OCR line breaks: join lone prices to previous line when it looks like "Name\n12.99"
  const rawLines = text.split(/\r?\n/).map((l) => l.trim());
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    if (!line) continue;
    const next = rawLines[i + 1];
    if (
      next &&
      /^(?:[\$£€]\s*)?\d{1,4}(?:[.,]\d{1,2})?$/.test(next) &&
      !/(?:[\$£€]\s*)?\d{1,4}(?:[.,]\d{1,2})?\s*$/.test(line) &&
      line.length >= 2
    ) {
      lines.push(`${line} ${next}`);
      i += 1;
      continue;
    }
    lines.push(line);
  }

  let categoryHint = null;

  const skipLine = (line) => {
    const lower = line.toLowerCase();
    if (/^(total|subtotal|tax|gst|vat|gratuity|service\s*charge)/i.test(line)) return true;
    if (/\b(phone|tel|call\s*us|fax|www\.|http|https|@\S+\.\S+)/i.test(line)) return true;
    if (/^\d{3}[-.\s]?\d{3}[-.\s]?\d{4}$/.test(line)) return true;
    if (line.length < 2) return true;
    if (/^(page|\d+\s*\/\s*\d+)/i.test(lower)) return true;
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skipLine(line)) continue;

    const hasTrailingPrice = /(?:[\$£€]\s*)?\d{1,4}(?:[.,]\d{1,2})?\s*$/.test(line);
    const looksLikeCategory =
      !hasTrailingPrice &&
      line.length <= 56 &&
      line === line.toUpperCase() &&
      /^[A-Z0-9\s&'’\-\u2019]+$/i.test(line) &&
      line.split(/\s+/).length <= 10;

    if (looksLikeCategory) {
      categoryHint = line.replace(/\s+/g, ' ').trim();
      continue;
    }

    const isProseDescriptionLine = (candidate) => {
      if (!candidate || candidate.length < 4 || candidate.length > MAX_DESCRIPTION_LEN) return false;
      if (skipLine(candidate)) return false;
      if (parseLineIntoItem(candidate)) return false;
      const tp = /(?:[\$£€]\s*)?\d{1,4}(?:[.,]\d{1,2})?\s*$/.test(candidate);
      const catLike =
        !tp &&
        candidate.length <= 56 &&
        candidate === candidate.toUpperCase() &&
        /^[A-Z0-9\s&'’\-\u2019]+$/i.test(candidate) &&
        candidate.split(/\s+/).length <= 10;
      if (catLike) return false;
      if (!/[a-zA-Z]/.test(candidate)) return false;
      return true;
    };

    const parsed = parseLineIntoItem(line);
    if (parsed) {
      let description = parsed.description || null;
      if (!description) {
        const nextLine = lines[i + 1];
        if (nextLine && isProseDescriptionLine(nextLine)) {
          description = nextLine.trim().substring(0, MAX_DESCRIPTION_LEN);
          i += 1;
        }
      }
      items.push({
        name: parsed.name,
        price: parsed.price,
        categoryHint: categoryHint || null,
        description,
      });
    }
  }

  return items;
}

/**
 * Match parsed rows to existing menu items (suggestions).
 * @param {Array<{ name: string, price: number }>} parsedItems
 * @param {Array<{ id: number, name: string }>} existingMenuItems
 */
function matchMenuItems(parsedItems, existingMenuItems) {
  const stock = existingMenuItems || [];
  return parsedItems.map((row) => {
    const invName = row.name;
    let matched = stock.find((s) => s.name && s.name.toLowerCase() === invName.toLowerCase());

    if (!matched) {
      matched = stock.find(
        (s) =>
          s.name &&
          (invName.toLowerCase().includes(s.name.toLowerCase()) ||
            s.name.toLowerCase().includes(invName.toLowerCase()))
      );
    }

    if (!matched) {
      const invWords = invName.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      matched = stock.find((s) => {
        if (!s.name) return false;
        const sw = s.name.toLowerCase().split(/\s+/);
        return invWords.some((w) => sw.includes(w));
      });
    }

    return {
      name: row.name,
      price: row.price,
      categoryHint: row.categoryHint || null,
      description: row.description != null ? row.description : null,
      suggestedMatch: matched ? { id: matched.id, name: matched.name } : null,
    };
  });
}

/**
 * Add course_type and category / category_id from section hint + tenant categories.
 * @param {Array<Record<string, unknown>>} rows
 * @param {Array<{ id: number, name: string }>} tenantCategories
 */
function enrichImportRows(rows, tenantCategories) {
  const cats = tenantCategories || [];
  return rows.map((row) => {
    const hint = row.categoryHint != null ? String(row.categoryHint) : null;
    const course_type = inferCourseTypeFromSection(hint);
    const { category_id, category } = matchCategoryHintToCategory(hint, cats);
    return {
      ...row,
      course_type: course_type || null,
      category_id: category_id != null ? category_id : null,
      category: category != null ? category : null,
    };
  });
}

/**
 * @param {string} filePath
 * @param {string} [originalname]
 * @returns {Promise<string>}
 */
async function extractTextFromFile(filePath, originalname) {
  const ext = path.extname(originalname || filePath).toLowerCase();
  if (ext === '.pdf') {
    const dataBuffer = fs.readFileSync(filePath);
    const text = await extractPdfText(dataBuffer);
    const condensed = text.replace(/\s/g, '');
    if (condensed.length < MIN_PDF_TEXT_CHARS) {
      const err = new Error(
        'This PDF looks scanned or has very little text. Try exporting the menu as JPEG or PNG images, or use a text-based PDF.'
      );
      err.code = 'SCANNED_OR_EMPTY_PDF';
      throw err;
    }
    return text;
  }

  const { data: { text: ocrText } } = await Tesseract.recognize(filePath, 'eng', {
    logger: () => {},
  });
  return ocrText || '';
}

/**
 * @param {string} filePath
 * @param {string} originalname
 * @param {Array<{ id: number, name: string }>} existingMenuItems
 * @param {Array<{ id: number, name: string }>} [tenantCategories]
 */
async function buildImportPreview(filePath, originalname, existingMenuItems, tenantCategories = []) {
  const rawText = await extractTextFromFile(filePath, originalname);
  const rawTextLength = rawText.length;
  const parsed = parseMenuText(rawText);
  const matched = matchMenuItems(parsed, existingMenuItems);
  const items = enrichImportRows(matched, tenantCategories);
  const categories = (tenantCategories || []).map((c) => ({ id: c.id, name: c.name }));
  return { rawTextLength, items, categories };
}

/**
 * Bulk insert imported menu items in one transaction.
 * @param {import('sqlite3').Database} db
 * @param {number} tenantId
 * @param {Array<Record<string, unknown>>} items
 * @param {(event: string, payload: unknown) => void} emitUpdate
 * @param {import('express').Response} res
 */
function commitMenuImportItems(db, tenantId, items, emitUpdate, res) {
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'items array is required' });
  }
  if (items.length > 500) {
    return res.status(400).json({ error: 'Too many items in one request' });
  }

  db.run('BEGIN IMMEDIATE', (beginErr) => {
    if (beginErr) return res.status(500).json({ error: beginErr.message });

    const createdIds = [];
    let index = 0;

    const insertNext = () => {
      if (index >= items.length) {
        return db.run('COMMIT', (commitErr) => {
          if (commitErr) return res.status(500).json({ error: commitErr.message });
          emitUpdate('menu-items:updated', null);
          return res.status(201).json({
            message: 'Menu items imported',
            created: createdIds.length,
            ids: createdIds,
          });
        });
      }

      const row = items[index];
      const pos = index;
      index += 1;

      const name = row.name != null ? String(row.name).trim() : '';
      const price = row.price != null ? parseFloat(row.price) : NaN;
      if (!name || Number.isNaN(price)) {
        return db.run('ROLLBACK', () => {
          res.status(400).json({ error: `Invalid item at index ${pos}: name and numeric price are required` });
        });
      }

      const description = row.description != null ? row.description : null;
      const category = row.category != null ? row.category : null;
      const category_id = row.category_id != null ? row.category_id : null;
      const image_url = row.image_url != null ? row.image_url : null;
      const is_available = row.is_available !== undefined ? (row.is_available ? 1 : 0) : 1;
      const preparation_time = row.preparation_time != null ? row.preparation_time : null;
      const calories = row.calories != null ? row.calories : null;
      const tax_rate = row.tax_rate != null ? parseFloat(row.tax_rate) || 0 : 0;
      const display_order = row.display_order != null ? parseInt(String(row.display_order), 10) || 0 : 0;
      const is_featured = row.is_featured ? 1 : 0;
      const is_seasonal = row.is_seasonal ? 1 : 0;
      const course_type = row.course_type || null;
      const default_course_id = row.default_course_id || null;
      const spice_level = row.spice_level != null ? row.spice_level : 0;
      const serving_size = row.serving_size || null;
      const print_station_id = row.print_station_id || null;

      db.run(
        `INSERT INTO menu_items (name, description, price, category, image_url, is_available,
          category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
          course_type, default_course_id, spice_level, serving_size, print_station_id, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          name,
          description,
          price,
          category,
          image_url,
          is_available,
          category_id,
          preparation_time,
          calories,
          tax_rate,
          display_order,
          is_featured,
          is_seasonal,
          course_type,
          default_course_id,
          spice_level,
          serving_size,
          print_station_id,
          tenantId,
        ],
        function (insErr) {
          if (insErr) {
            return db.run('ROLLBACK', () => {
              res.status(500).json({ error: insErr.message });
            });
          }
          createdIds.push(this.lastID);
          insertNext();
        }
      );
    };

    insertNext();
  });
}

module.exports = {
  MIN_PDF_TEXT_CHARS,
  MAX_DESCRIPTION_LEN,
  parseMenuText,
  parseLineIntoItem,
  matchMenuItems,
  inferCourseTypeFromSection,
  matchCategoryHintToCategory,
  enrichImportRows,
  extractTextFromFile,
  buildImportPreview,
  commitMenuImportItems,
};

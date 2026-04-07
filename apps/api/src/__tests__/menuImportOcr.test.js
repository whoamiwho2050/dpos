const {
  parseMenuText,
  matchMenuItems,
  inferCourseTypeFromSection,
  matchCategoryHintToCategory,
  enrichImportRows,
} = require('../services/menuImportOcr');

describe('parseMenuText', () => {
  test('extracts lines with trailing prices', () => {
    const text = `
APPETIZERS
Spring Rolls    $6.50
Garlic Bread  4.00
Chicken Wings  $12.00
`;
    const items = parseMenuText(text);
    const spring = items.find((i) => i.name.toLowerCase().includes('spring'));
    expect(spring?.name.toLowerCase()).toContain('rolls');
    expect(spring?.price).toBe(6.5);
    expect(items.find((i) => i.name.toLowerCase().includes('garlic'))?.price).toBe(4);
  });

  test('whole-number menu prices', () => {
    const text = 'House Soup 8\nSide Salad 6';
    const items = parseMenuText(text);
    expect(items).toHaveLength(2);
    expect(items[0].price).toBe(8);
    expect(items[1].price).toBe(6);
  });

  test('merges OCR line break when price is alone on next line', () => {
    const text = 'Grilled Salmon\n24.00';
    const items = parseMenuText(text);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name.toLowerCase()).toContain('salmon');
    expect(items[0].price).toBe(24);
  });

  test('handles dot leaders', () => {
    const text = 'Margherita Pizza .......... $14.99';
    const items = parseMenuText(text);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].price).toBe(14.99);
  });

  test('skips total lines', () => {
    const text = 'Subtotal $10\nTotal $45.00';
    const items = parseMenuText(text);
    expect(items.length).toBe(0);
  });

  test('attaches following line as description when it is prose', () => {
    const text = 'Fish Tacos 14\nWith slaw and lime crema';
    const items = parseMenuText(text);
    expect(items.length).toBe(1);
    expect(items[0].name.toLowerCase()).toContain('taco');
    expect(items[0].description).toMatch(/slaw/i);
  });

  test('same-line em dash splits name and description', () => {
    const text = 'Burger — Angus beef and cheddar 16';
    const items = parseMenuText(text);
    expect(items.length).toBe(1);
    expect(items[0].name.toLowerCase()).toContain('burger');
    expect(items[0].description).toMatch(/angus/i);
    expect(items[0].price).toBe(16);
  });
});

describe('inferCourseTypeFromSection', () => {
  test('maps common headers', () => {
    expect(inferCourseTypeFromSection('DESSERTS')).toBe('dessert');
    expect(inferCourseTypeFromSection('Main Courses')).toBe('main');
    expect(inferCourseTypeFromSection('Wine & Beer')).toBe('beverage');
    expect(inferCourseTypeFromSection('Small Plates')).toBe('appetizer');
  });

  test('returns null when unknown', () => {
    expect(inferCourseTypeFromSection('Chef specials')).toBeNull();
  });
});

describe('matchCategoryHintToCategory', () => {
  test('exact and fuzzy match tenant categories', () => {
    const cats = [
      { id: 1, name: 'Lunch' },
      { id: 2, name: 'Small Plates' },
    ];
    expect(matchCategoryHintToCategory('Lunch', cats).category_id).toBe(1);
    expect(matchCategoryHintToCategory('SMALL PLATES', cats).category_id).toBe(2);
  });
});

describe('enrichImportRows', () => {
  test('adds course_type and category from hint', () => {
    const rows = [
      {
        name: 'Cake',
        price: 7,
        categoryHint: 'DESSERTS',
        description: null,
        suggestedMatch: null,
      },
    ];
    const cats = [{ id: 10, name: 'Desserts' }];
    const out = enrichImportRows(rows, cats);
    expect(out[0].course_type).toBe('dessert');
    expect(out[0].category_id).toBe(10);
    expect(out[0].category).toBe('Desserts');
  });
});

describe('matchMenuItems', () => {
  test('exact match', () => {
    const parsed = [{ name: 'Caesar Salad', price: 9.5, categoryHint: null, description: null }];
    const existing = [{ id: 3, name: 'Caesar Salad' }];
    const out = matchMenuItems(parsed, existing);
    expect(out[0].suggestedMatch).toEqual({ id: 3, name: 'Caesar Salad' });
  });

  test('partial match', () => {
    const parsed = [{ name: 'House Burger Meal', price: 15, categoryHint: null }];
    const existing = [{ id: 1, name: 'House Burger' }];
    const out = matchMenuItems(parsed, existing);
    expect(out[0].suggestedMatch).toEqual({ id: 1, name: 'House Burger' });
  });

  test('no match returns null', () => {
    const parsed = [{ name: 'Xyzzy Plugh', price: 1, categoryHint: null }];
    const existing = [{ id: 1, name: 'Unrelated Dish' }];
    const out = matchMenuItems(parsed, existing);
    expect(out[0].suggestedMatch).toBeNull();
  });
});

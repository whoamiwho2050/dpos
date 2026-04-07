const { sqliteSqlToPg } = require('../db/sqliteSqlToPg');

describe('sqliteSqlToPg', () => {
  it('converts PK autoincrement and booleans', () => {
    const s = sqliteSqlToPg(
      'CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, ok BOOLEAN DEFAULT 1, bad BOOLEAN DEFAULT 0, at DATETIME)'
    );
    expect(s).toContain('SERIAL PRIMARY KEY');
    expect(s).toContain('BOOLEAN DEFAULT TRUE');
    expect(s).toContain('BOOLEAN DEFAULT FALSE');
    expect(s).toContain('TIMESTAMP');
  });

  it('converts date/time helpers and strftime', () => {
    expect(sqliteSqlToPg("WHERE x >= date('now')")).toContain('CURRENT_DATE');
    expect(sqliteSqlToPg("strftime('%H', created_at)")).toMatch(/TO_CHAR/);
  });

  it('converts GROUP_CONCAT to string_agg', () => {
    expect(sqliteSqlToPg("GROUP_CONCAT(mi.name, ', ')")).toMatch(/string_agg/);
  });
});

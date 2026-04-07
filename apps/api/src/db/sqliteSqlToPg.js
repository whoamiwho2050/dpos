'use strict';

/**
 * Best-effort SQLite → PostgreSQL DDL/DML string conversion for bootstrap and runtime.
 * Not exhaustive; extend as new SQLite-only syntax appears in queries.
 */
function sqliteSqlToPg(sql) {
  if (typeof sql !== 'string') return sql;
  let s = sql;

  s = s.replace(/\bINTEGER PRIMARY KEY AUTOINCREMENT\b/gi, 'SERIAL PRIMARY KEY');
  s = s.replace(/\bBOOLEAN DEFAULT 1\b/gi, 'BOOLEAN DEFAULT TRUE');
  s = s.replace(/\bBOOLEAN DEFAULT 0\b/gi, 'BOOLEAN DEFAULT FALSE');
  s = s.replace(/\bDATETIME\b/gi, 'TIMESTAMP');
  s = s.replace(/\bAUTOINCREMENT\b/gi, '');

  s = s.replace(/\bdate\('now'\)/gi, 'CURRENT_DATE');
  s = s.replace(/\btime\('now'\)/gi, 'CURRENT_TIME');
  s = s.replace(/strftime\('%w',\s*([a-zA-Z0-9_.]+)\)/gi, 'EXTRACT(DOW FROM $1)');
  s = s.replace(/strftime\('%H',\s*([a-zA-Z0-9_.]+)\)/gi, "TO_CHAR($1, 'HH24')");
  s = s.replace(/GROUP_CONCAT\s*\(\s*([^,()]+)\s*,\s*'([^']*)'\s*\)/gi, 'string_agg($1::text, \'$2\')');

  return s;
}

module.exports = { sqliteSqlToPg };

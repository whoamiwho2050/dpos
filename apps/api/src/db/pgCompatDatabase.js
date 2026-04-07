'use strict';

const { sqliteSqlToPg } = require('./sqliteSqlToPg');

function toNumberedParams(sql, params) {
  const values = params && params.length ? [...params] : [];
  let n = 0;
  const text = sql.replace(/\?/g, () => `$${++n}`);
  return { text, values };
}

function stripInsertOrIgnore(sql) {
  if (/INSERT\s+OR\s+IGNORE/i.test(sql)) {
    return { sql: sql.replace(/\s+OR\s+IGNORE\s+/i, ' '), ignoreUnique: true };
  }
  return { sql, ignoreUnique: false };
}

function maybeAppendReturningId(sql) {
  const t = sql.trim();
  if (!/^INSERT\s+INTO/i.test(t)) return sql;
  if (/RETURNING/i.test(t)) return sql;
  if (/\)\s*SELECT\b/i.test(t)) return sql;
  if (!/\bVALUES\b/i.test(t)) return sql;
  const base = sql.replace(/;\s*$/, '');
  return `${base} RETURNING id`;
}

function prepareRunSql(originalSql) {
  let { sql, ignoreUnique } = stripInsertOrIgnore(originalSql);
  sql = sqliteSqlToPg(sql);
  sql = maybeAppendReturningId(sql);
  return { sql, ignoreUnique };
}

class PgStatement {
  constructor(db, sqlOriginal) {
    this._db = db;
    this._sqlOriginal = sqlOriginal;
  }

  run(params, cb) {
    if (typeof params === 'function') {
      cb = params;
      params = [];
    }
    const { sql, ignoreUnique } = prepareRunSql(this._sqlOriginal);
    const { text, values } = toNumberedParams(sql, params || []);
    this._db._runQueued(text, values, ignoreUnique, cb);
  }

  finalize(cb) {
    if (cb) process.nextTick(cb);
  }
}

class PgCompatDatabase {
  constructor(pool) {
    this.pool = pool;
    this._driver = 'pg';
    this._tail = Promise.resolve();
  }

  _serial(fn) {
    const next = this._tail.then(() => fn());
    this._tail = next.catch(() => {});
    return next;
  }

  _runQueued(text, values, ignoreUnique, cb) {
    this._serial(async () => {
      try {
        const res = await this.pool.query(text, values);
        const row = res.rows[0];
        const ctx = {
          lastID: row && row.id != null ? Number(row.id) : undefined,
          changes: res.rowCount ?? 0,
        };
        if (cb) cb.call(ctx, null);
      } catch (err) {
        if (ignoreUnique && err.code === '23505') {
          if (cb) cb.call({ lastID: undefined, changes: 0 }, null);
          return;
        }
        if (err.code === '42701' && /ADD COLUMN/i.test(text)) {
          if (cb) cb.call({ lastID: 0, changes: 0 }, null);
          return;
        }
        if (err.code === '42P01' && /ADD COLUMN/i.test(text)) {
          if (cb) cb.call({ lastID: 0, changes: 0 }, null);
          return;
        }
        if (cb) cb(err);
      }
    });
  }

  serialize(callback) {
    callback();
  }

  prepare(sql) {
    return new PgStatement(this, sql);
  }

  run(sql, ...args) {
    let params = [];
    let cb = null;
    if (args.length && typeof args[args.length - 1] === 'function') {
      cb = args.pop();
    }
    if (args.length && Array.isArray(args[0])) params = args[0];
    else if (args.length) params = args;

    let { sql: s, ignoreUnique } = stripInsertOrIgnore(sql);
    s = sqliteSqlToPg(s);
    s = maybeAppendReturningId(s);
    const { text, values } = toNumberedParams(s, params);
    this._runQueued(text, values, ignoreUnique, cb);
  }

  _normalizePragmaAll(sql) {
    const m = /^\s*PRAGMA\s+table_info\((\w+)\)\s*$/i.exec(sql);
    if (!m) return null;
    const table = m[1].toLowerCase();
    const text = `SELECT column_name AS name, data_type AS type, CASE WHEN is_nullable = 'NO' THEN 1 ELSE 0 END AS notnull FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`;
    return { text, values: [table] };
  }

  get(sql, ...args) {
    let params = [];
    let cb = null;
    if (args.length && typeof args[args.length - 1] === 'function') {
      cb = args.pop();
    }
    if (args.length && Array.isArray(args[0])) params = args[0];
    else if (args.length) params = args;

    const pragma = this._normalizePragmaAll(sql);
    let text;
    let values;
    if (pragma) {
      text = pragma.text;
      values = pragma.values;
    } else {
      const conv = sqliteSqlToPg(sql);
      const numbered = toNumberedParams(conv, params);
      text = numbered.text;
      values = numbered.values;
    }

    this._serial(async () => {
      try {
        const res = await this.pool.query(text, values);
        if (cb) cb(null, res.rows[0]);
      } catch (err) {
        if (cb) cb(err);
      }
    });
  }

  all(sql, ...args) {
    let params = [];
    let cb = null;
    if (args.length && typeof args[args.length - 1] === 'function') {
      cb = args.pop();
    }
    if (args.length && Array.isArray(args[0])) params = args[0];
    else if (args.length) params = args;

    const pragma = this._normalizePragmaAll(sql);
    let text;
    let values;
    if (pragma) {
      text = pragma.text;
      values = pragma.values;
    } else {
      const conv = sqliteSqlToPg(sql);
      const numbered = toNumberedParams(conv, params);
      text = numbered.text;
      values = numbered.values;
    }

    this._serial(async () => {
      try {
        const res = await this.pool.query(text, values);
        if (cb) cb(null, res.rows || []);
      } catch (err) {
        if (cb) cb(err);
      }
    });
  }

  close(cb) {
    this.pool
      .end()
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }
}

module.exports = PgCompatDatabase;

/**
 * Lightweight request validation middleware using plain schemas.
 *
 * Schema format:
 *   { body: { field: { type: 'string', required: true } }, query: { ... }, params: { ... } }
 *
 * Supported types: 'string', 'number', 'boolean', 'array', 'object'
 */

function validate(schema) {
  return (req, res, next) => {
    const errors = [];

    for (const source of ['body', 'query', 'params']) {
      if (!schema[source]) continue;
      const data = req[source] || {};

      for (const [field, rules] of Object.entries(schema[source])) {
        const value = data[field];

        if (rules.required && (value === undefined || value === null || value === '')) {
          errors.push(`${source}.${field} is required`);
          continue;
        }

        if (value !== undefined && value !== null && value !== '' && rules.type) {
          const actualType = Array.isArray(value) ? 'array' : typeof value;
          if (actualType !== rules.type) {
            errors.push(`${source}.${field} must be of type ${rules.type}`);
          }
        }

        if (value && rules.enum && !rules.enum.includes(value)) {
          errors.push(`${source}.${field} must be one of: ${rules.enum.join(', ')}`);
        }

        if (value && rules.minLength && typeof value === 'string' && value.length < rules.minLength) {
          errors.push(`${source}.${field} must be at least ${rules.minLength} characters`);
        }

        if (value && rules.maxLength && typeof value === 'string' && value.length > rules.maxLength) {
          errors.push(`${source}.${field} must be at most ${rules.maxLength} characters`);
        }
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({ success: false, errors });
    }

    next();
  };
}

module.exports = validate;

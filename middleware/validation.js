function validateBody(schema) {
  return (req, res, next) => {
    const errors = [];
    const body = req.body || {};
    for (const [field, rules] of Object.entries(schema || {})) {
      const val = body[field];
      if (rules.required && (val === undefined || val === null || (typeof val === 'string' && val.trim() === ''))) {
        errors.push({ field, error: 'required' });
        continue;
      }
      if (val !== undefined && val !== null) {
        if (rules.type === 'number') {
          const num = Number(val);
          if (!Number.isFinite(num)) errors.push({ field, error: 'must_be_number' });
          if (rules.min !== undefined && num < rules.min) errors.push({ field, error: `min_${rules.min}` });
          if (rules.max !== undefined && num > rules.max) errors.push({ field, error: `max_${rules.max}` });
        } else if (rules.type === 'string') {
          const s = String(val);
          if (rules.minLength !== undefined && s.length < rules.minLength) errors.push({ field, error: `min_length_${rules.minLength}` });
          if (rules.maxLength !== undefined && s.length > rules.maxLength) errors.push({ field, error: `max_length_${rules.maxLength}` });
        } else if (rules.type === 'boolean') {
          if (!(val === true || val === false || val === 0 || val === 1)) errors.push({ field, error: 'must_be_boolean' });
        }
        if (Array.isArray(rules.enum) && !rules.enum.includes(val)) {
          errors.push({ field, error: 'invalid_value' });
        }
      }
    }
    if (errors.length) return res.status(400).json({ error: 'Validation failed', fields: errors });
    next();
  };
}

module.exports = { validateBody };
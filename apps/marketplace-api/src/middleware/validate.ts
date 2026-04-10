import { Request, Response, NextFunction } from 'express';

interface FieldRule {
  type: 'string' | 'number' | 'boolean' | 'array';
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  enum?: string[];
}

interface ValidationSchema {
  body?: Record<string, FieldRule>;
}

export function validate(schema: ValidationSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: string[] = [];

    if (schema.body) {
      for (const [field, rule] of Object.entries(schema.body)) {
        const value = req.body[field];
        if (rule.required && (value === undefined || value === null || value === '')) {
          errors.push(`body.${field} is required`);
          continue;
        }
        if (value === undefined || value === null) continue;
        if (rule.type === 'string' && typeof value !== 'string') {
          errors.push(`body.${field} must be a string`);
        }
        if (rule.type === 'number' && typeof value !== 'number') {
          errors.push(`body.${field} must be a number`);
        }
        if (rule.type === 'boolean' && typeof value !== 'boolean') {
          errors.push(`body.${field} must be a boolean`);
        }
        if (rule.type === 'string' && typeof value === 'string') {
          if (rule.minLength && value.length < rule.minLength) {
            errors.push(`body.${field} must be at least ${rule.minLength} characters`);
          }
          if (rule.maxLength && value.length > rule.maxLength) {
            errors.push(`body.${field} must be at most ${rule.maxLength} characters`);
          }
          if (rule.enum && !rule.enum.includes(value)) {
            errors.push(`body.${field} must be one of: ${rule.enum.join(', ')}`);
          }
        }
        if (rule.type === 'number' && typeof value === 'number') {
          if (rule.min !== undefined && value < rule.min) {
            errors.push(`body.${field} must be at least ${rule.min}`);
          }
          if (rule.max !== undefined && value > rule.max) {
            errors.push(`body.${field} must be at most ${rule.max}`);
          }
        }
      }
    }

    if (errors.length > 0) {
      res.status(400).json({ success: false, errors });
      return;
    }
    next();
  };
}

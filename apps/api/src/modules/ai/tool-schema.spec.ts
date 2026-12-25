import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { compactToolSchema, sanitizeSchemaForGemini, zodToToolSchema } from './tool-schema';

describe('zodToToolSchema', () => {
  it('converts a Zod object schema (input side) to JSON Schema without $schema', () => {
    const schema = z.object({
      amount: z.number().positive().max(1_000_000).describe('Số tiền'),
      categoryName: z.string().trim().min(1).max(60).optional(),
      type: z.enum(['INCOME', 'EXPENSE']),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    });

    const json = zodToToolSchema(schema);

    expect(json).not.toHaveProperty('$schema');
    expect(json.type).toBe('object');
    expect(json.required).toEqual(['amount', 'type']);
    const properties = json.properties as Record<string, Record<string, unknown>>;
    expect(properties.amount).toMatchObject({ type: 'number', description: 'Số tiền' });
    expect(properties.amount).toHaveProperty('maximum', 1_000_000);
    expect(properties.categoryName).toMatchObject({ type: 'string', minLength: 1, maxLength: 60 });
    expect(properties.categoryName).not.toHaveProperty('description');
    expect(properties.type).toMatchObject({ type: 'string', enum: ['INCOME', 'EXPENSE'] });
    expect(properties.date).toMatchObject({ type: 'string' });
  });

  it('handles empty object schemas (tools with no arguments)', () => {
    const json = zodToToolSchema(z.object({}));
    expect(json).toMatchObject({ type: 'object', properties: {} });
    expect(json).not.toHaveProperty('$schema');
    expect(json).not.toHaveProperty('required');
  });
});

describe('sanitizeSchemaForGemini', () => {
  it('uppercases types recursively, strips unsupported keys and keeps allowlisted constraints', () => {
    const input = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      additionalProperties: false,
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Số tiền' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string', minLength: 1 } },
            required: ['name'],
            additionalProperties: false,
          },
        },
        nested: {
          type: 'object',
          properties: { flag: { type: 'boolean', default: false } },
          default: {},
        },
      },
      required: ['amount'],
    };

    const sanitized = sanitizeSchemaForGemini(input);

    expect(sanitized).toEqual({
      type: 'OBJECT',
      properties: {
        amount: { type: 'NUMBER', maximum: 100, description: 'Số tiền' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { name: { type: 'STRING', minLength: 1 } },
            required: ['name'],
          },
        },
        nested: {
          type: 'OBJECT',
          properties: { flag: { type: 'BOOLEAN' } },
        },
      },
      required: ['amount'],
    });
    expect(sanitized).not.toHaveProperty('$schema');
    expect(sanitized).not.toHaveProperty('additionalProperties');
  });

  it('does not mutate the shared schema passed to both providers', () => {
    const shared = { type: 'object', properties: { name: { type: 'string' } } };
    sanitizeSchemaForGemini(shared);
    expect(shared.properties.name.type).toBe('string');
  });
});

describe('compactToolSchema', () => {
  it('keeps what guides the model and drops what the server re-checks', () => {
    const schema = z.object({
      // A field named like a dropped keyword must survive.
      pattern: z.string().max(60).describe('Mẫu'),
      amount: z.number().positive().max(999_999_999_999).optional(),
      limit: z.number().int().min(1).max(50).default(10),
      items: z.array(z.object({ kind: z.enum(['A', 'B']) }).strict()).max(5),
    });

    expect(compactToolSchema(zodToToolSchema(schema))).toEqual({
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Mẫu' },
        amount: { type: 'number' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { kind: { type: 'string', enum: ['A', 'B'] } },
            required: ['kind'],
          },
        },
      },
      required: ['pattern', 'items'],
    });
  });
});

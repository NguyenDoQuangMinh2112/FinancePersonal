import { z } from 'zod';

/** JSON Schema object passed to LLM providers as a function/tool parameter schema. */
export type JsonSchemaObject = Record<string, unknown>;

/**
 * Single source of truth for converting a tool's Zod inputSchema to JSON Schema
 * (shared by Groq and Gemini; Gemini only sanitizes the result for its OpenAPI
 * subset via `sanitizeSchemaForGemini`).
 */
export function zodToToolSchema(schema: z.ZodType): JsonSchemaObject {
  const raw = z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' }) as Record<
    string,
    unknown
  >;
  const { $schema: _schema, ...rest } = raw;
  return rest;
}

/** Constraints `ToolRegistryService.execute` re-checks anyway; they only cost prompt tokens. */
const SERVER_CHECKED_KEYS = new Set([
  'additionalProperties',
  'pattern',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'exclusiveMinimum',
  'default',
]);
/** Bounds this large (safe integers, the VND cap) tell the model nothing. */
const MEANINGFUL_BOUND = 1_000_000;

/**
 * The schema as sent to the model: names, types, enums, required fields, descriptions and small
 * bounds. A bad argument still comes back to the model as a Zod error it can correct.
 */
export function compactToolSchema(schema: JsonSchemaObject): JsonSchemaObject {
  const result: JsonSchemaObject = {};
  for (const [key, value] of Object.entries(schema)) {
    if (SERVER_CHECKED_KEYS.has(key)) continue;
    if ((key === 'minimum' || key === 'maximum') && Math.abs(Number(value)) > MEANINGFUL_BOUND) {
      continue;
    }
    if (key === 'properties') {
      result.properties = Object.fromEntries(
        Object.entries(value as Record<string, JsonSchemaObject>).map(([name, property]) => [
          name,
          compactToolSchema(property),
        ]),
      );
    } else if (key === 'items') {
      result.items = compactToolSchema(value as JsonSchemaObject);
    } else {
      result[key] = value;
    }
  }
  return result;
}

const GEMINI_ALLOWED_KEYS = new Set([
  'type',
  'description',
  'properties',
  'items',
  'required',
  'enum',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'nullable',
  'format',
]);

/**
 * Gemini functionDeclarations accept an OpenAPI-subset schema: uppercase types,
 * no `$schema`, no `additionalProperties`, no `default`, and a small keyword
 * allowlist. Sanitizes recursively without touching the shared Zod conversion.
 */
export function sanitizeSchemaForGemini(schema: JsonSchemaObject): JsonSchemaObject {
  const result: JsonSchemaObject = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!GEMINI_ALLOWED_KEYS.has(key) || value === undefined) continue;
    if (key === 'type') {
      if (typeof value === 'string') result.type = value.toUpperCase();
      else if (Array.isArray(value)) {
        const types = value.filter((item): item is string => typeof item === 'string');
        if (types.length === 1) result.type = types[0]!.toUpperCase();
      }
      continue;
    }
    if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
      const properties: Record<string, JsonSchemaObject> = {};
      for (const [propName, propSchema] of Object.entries(value as Record<string, unknown>)) {
        if (propSchema && typeof propSchema === 'object' && !Array.isArray(propSchema)) {
          properties[propName] = sanitizeSchemaForGemini(propSchema as JsonSchemaObject);
        }
      }
      result.properties = properties;
      continue;
    }
    if (key === 'items' && value && typeof value === 'object' && !Array.isArray(value)) {
      result.items = sanitizeSchemaForGemini(value as JsonSchemaObject);
      continue;
    }
    result[key] = value;
  }
  return result;
}

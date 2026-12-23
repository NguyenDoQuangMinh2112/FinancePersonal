import { z } from 'zod';
import { emailFieldSchema, passwordFieldSchema } from './fields';

/** Mirrors the auth contract (API_SPECIFICATION.md §2) with Vietnamese messages. */
export const loginSchema = z.object({
  email: emailFieldSchema,
  password: passwordFieldSchema,
});

export type LoginFormValues = z.infer<typeof loginSchema>;

/**
 * Runtime data-source switch.
 *
 * Unit tests (Vitest sets `MODE === 'test'`) drive the deterministic preview
 * stores backed by localStorage, so the migrated app can keep exercising the
 * original seeded calendar/shopping/auth flows. Every other mode (dev, build,
 * preview) talks to the NestJS API through `lib/api-client`.
 */
export const USE_PREVIEW_STORES = import.meta.env.MODE === 'test';

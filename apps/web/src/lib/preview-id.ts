/** Client-side IDs for preview-created calendar events, shopping items and sub-records. */
export function createPreviewId(prefix: string): string {
  const cryptoObject = typeof globalThis.crypto === 'undefined' ? undefined : globalThis.crypto;
  if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
    return `${prefix}-${cryptoObject.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

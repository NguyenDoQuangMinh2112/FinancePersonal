export interface HealthResponse {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  storage: 'writable' | 'unwritable';
  version: string;
}

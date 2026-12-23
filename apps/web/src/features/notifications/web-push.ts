import type { CreateWebPushSubscriptionInput } from '@finmate/contracts';

export type WebPushSupport = 'supported' | 'unsupported' | 'insecure';

const SERVICE_WORKER_URL = '/sw.js';

export function getWebPushSupport(): WebPushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  // Browsers hide the push APIs outside secure contexts, so report HTTPS first.
  if (!window.isSecureContext) return 'insecure';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return 'unsupported';
  return 'supported';
}

/** VAPID public key (base64url) → the byte array `PushManager.subscribe` expects. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

/** This browser's current push subscription, if the FinMate worker has one. */
export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Registers the worker and subscribes with the server VAPID key. Must run from
 * a click handler: the permission prompt is only allowed on a user gesture.
 */
export async function subscribeBrowserToPush(
  publicKey: string,
): Promise<{ subscription: PushSubscription; input: CreateWebPushSubscriptionInput }> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
    await subscription.unsubscribe();
    throw new Error('Push subscription is missing keys');
  }
  return {
    subscription,
    input: {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      userAgent: navigator.userAgent.slice(0, 300),
    },
  };
}

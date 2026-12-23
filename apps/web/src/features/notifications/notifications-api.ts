import type {
  CompleteZaloLinkInput,
  CreateWebPushSubscriptionInput,
  EmailDigestFrequency,
  EmailDigestPreferencesDto,
  EmailDigestPreviewDto,
  EmailDigestUnsubscribeResponse,
  NotificationChannel,
  NotificationDeliveryDto,
  NotificationDeliveryListResponse,
  NotificationDto,
  NotificationListResponse,
  NotificationPreferencesDto,
  NotificationReadAllResponse,
  NotificationTestResponse,
  UpdateEmailDigestPreferencesInput,
  UpdateNotificationPreferencesInput,
  WebPushConfigDto,
  WebPushSubscriptionDto,
  ZaloLinkCompleteResponse,
  ZaloLinkStartResponse,
  ZaloStatusDto,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

/** In-app notifications + D21 external channel API (docs/API_SPECIFICATION.md §16). */
export const notificationKeys = {
  all: ['notifications'] as const,
  bell: ['notifications', 'bell'] as const,
  preferences: ['notifications', 'preferences'] as const,
  webPushConfig: ['notifications', 'web-push', 'config'] as const,
  webPushSubscriptions: ['notifications', 'web-push', 'subscriptions'] as const,
  zalo: ['notifications', 'zalo'] as const,
  deliveries: (channel: NotificationChannel | null) =>
    ['notifications', 'deliveries', channel ?? 'ALL'] as const,
  emailDigest: ['notifications', 'email-digest'] as const,
  // Under `deliveries`, so every delivery refresh (test sends, retries) covers it too.
  emailDigestDeliveries: ['notifications', 'deliveries', 'email-digest'] as const,
};

export const BELL_PAGE_SIZE = 8;

export function fetchNotifications(params: {
  page?: number;
  pageSize?: number;
  unreadOnly?: boolean;
}): Promise<NotificationListResponse> {
  return apiRequest<NotificationListResponse>('/notifications', { query: params });
}

export function markNotificationRead(id: string): Promise<NotificationDto> {
  return apiRequest<NotificationDto>(`/notifications/${id}/read`, { method: 'POST' });
}

export function markAllNotificationsRead(): Promise<NotificationReadAllResponse> {
  return apiRequest<NotificationReadAllResponse>('/notifications/read-all', { method: 'POST' });
}

export function fetchNotificationPreferences(): Promise<NotificationPreferencesDto> {
  return apiRequest<NotificationPreferencesDto>('/notifications/preferences');
}

export function updateNotificationPreferences(
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferencesDto> {
  return apiRequest<NotificationPreferencesDto>('/notifications/preferences', {
    method: 'PATCH',
    body: input,
  });
}

export function fetchWebPushConfig(): Promise<WebPushConfigDto> {
  return apiRequest<WebPushConfigDto>('/notifications/web-push/config');
}

export function fetchWebPushSubscriptions(): Promise<{ data: WebPushSubscriptionDto[] }> {
  return apiRequest<{ data: WebPushSubscriptionDto[] }>('/notifications/web-push/subscriptions');
}

export function createWebPushSubscription(
  input: CreateWebPushSubscriptionInput,
): Promise<WebPushSubscriptionDto> {
  return apiRequest<WebPushSubscriptionDto>('/notifications/web-push/subscriptions', {
    method: 'POST',
    body: input,
  });
}

export function deleteWebPushSubscription(id: string): Promise<void> {
  return apiRequest<void>(`/notifications/web-push/subscriptions/${id}`, { method: 'DELETE' });
}

export function fetchZaloStatus(): Promise<ZaloStatusDto> {
  return apiRequest<ZaloStatusDto>('/notifications/zalo');
}

export function startZaloLink(): Promise<ZaloLinkStartResponse> {
  return apiRequest<ZaloLinkStartResponse>('/notifications/zalo/link', { method: 'POST' });
}

export function completeZaloLink(input: CompleteZaloLinkInput): Promise<ZaloLinkCompleteResponse> {
  return apiRequest<ZaloLinkCompleteResponse>('/notifications/zalo/link/complete', {
    method: 'POST',
    body: input,
  });
}

export function unlinkZalo(): Promise<void> {
  return apiRequest<void>('/notifications/zalo/link', { method: 'DELETE' });
}

export function fetchDeliveries(params: {
  channel: NotificationChannel | null;
  page: number;
  pageSize: number;
}): Promise<NotificationDeliveryListResponse> {
  return apiRequest<NotificationDeliveryListResponse>('/notifications/deliveries', {
    query: { channel: params.channel ?? undefined, page: params.page, pageSize: params.pageSize },
  });
}

export function retryDelivery(id: string): Promise<NotificationDeliveryDto> {
  return apiRequest<NotificationDeliveryDto>(`/notifications/deliveries/${id}/retry`, {
    method: 'POST',
  });
}

export function sendTestNotification(
  channel: NotificationChannel,
): Promise<NotificationTestResponse> {
  return apiRequest<NotificationTestResponse>('/notifications/test', {
    method: 'POST',
    body: { channel },
  });
}

// Milo Email Digest (docs/API_SPECIFICATION.md §16.5)

export function fetchEmailDigestPreferences(): Promise<EmailDigestPreferencesDto> {
  return apiRequest<EmailDigestPreferencesDto>('/email-digests/preferences');
}

export function updateEmailDigestPreferences(
  input: UpdateEmailDigestPreferencesInput,
): Promise<EmailDigestPreferencesDto> {
  return apiRequest<EmailDigestPreferencesDto>('/email-digests/preferences', {
    method: 'PATCH',
    body: input,
  });
}

export function fetchEmailDigestPreview(
  frequency: EmailDigestFrequency,
): Promise<EmailDigestPreviewDto> {
  return apiRequest<EmailDigestPreviewDto>('/email-digests/preview', { query: { frequency } });
}

export function sendEmailDigestTest(): Promise<NotificationTestResponse> {
  return apiRequest<NotificationTestResponse>('/email-digests/test', { method: 'POST' });
}

export function fetchEmailDigestDeliveries(params: {
  page: number;
  pageSize: number;
}): Promise<NotificationDeliveryListResponse> {
  return apiRequest<NotificationDeliveryListResponse>('/email-digests/deliveries', {
    query: params,
  });
}

/** Public endpoint (the link comes from an email): no session token is sent. */
export function unsubscribeEmailDigest(token: string): Promise<EmailDigestUnsubscribeResponse> {
  return apiRequest<EmailDigestUnsubscribeResponse>('/email-digests/unsubscribe', {
    method: 'POST',
    body: { token },
    auth: false,
  });
}

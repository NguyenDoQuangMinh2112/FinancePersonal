import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationChannel } from '@finmate/contracts';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import {
  BELL_PAGE_SIZE,
  fetchDeliveries,
  fetchEmailDigestDeliveries,
  fetchEmailDigestPreferences,
  fetchNotificationPreferences,
  fetchNotifications,
  fetchWebPushConfig,
  fetchWebPushSubscriptions,
  fetchZaloStatus,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKeys,
  retryDelivery,
  sendEmailDigestTest,
  sendTestNotification,
  updateEmailDigestPreferences,
  updateNotificationPreferences,
} from './notifications-api';

export const DELIVERY_PAGE_SIZE = 10;

/**
 * Header bell: newest notifications plus the server unread count. Polls while
 * the tab is visible; preview/test mode keeps the demo list instead.
 */
export function useNotificationBell(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.bell,
    queryFn: () => fetchNotifications({ pageSize: BELL_PAGE_SIZE }),
    enabled: enabled && !USE_PREVIEW_STORES,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationRead,
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.bell }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.bell }),
  });
}

export function useNotificationPreferences() {
  return useQuery({
    queryKey: notificationKeys.preferences,
    queryFn: fetchNotificationPreferences,
  });
}

/** PATCH on change, never optimistic: the cache only takes the server's answer. */
export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (preferences) => {
      queryClient.setQueryData(notificationKeys.preferences, preferences);
    },
  });
}

export function useWebPushConfig() {
  return useQuery({ queryKey: notificationKeys.webPushConfig, queryFn: fetchWebPushConfig });
}

export function useWebPushSubscriptions(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.webPushSubscriptions,
    queryFn: fetchWebPushSubscriptions,
    enabled,
  });
}

export function useZaloStatus() {
  return useQuery({ queryKey: notificationKeys.zalo, queryFn: fetchZaloStatus });
}

export function useDeliveries(channel: NotificationChannel | null) {
  return useInfiniteQuery({
    queryKey: notificationKeys.deliveries(channel),
    queryFn: ({ pageParam }) =>
      fetchDeliveries({ channel, page: pageParam, pageSize: DELIVERY_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last?.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined,
  });
}

export function useRetryDelivery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: retryDelivery,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [...notificationKeys.all, 'deliveries'] }),
  });
}

/** The in-app test notification is created even when the provider fails, so refresh both. */
export function useSendTestNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sendTestNotification,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...notificationKeys.all, 'deliveries'] });
      void queryClient.invalidateQueries({ queryKey: notificationKeys.bell });
    },
  });
}

export function useEmailDigestPreferences() {
  return useQuery({
    queryKey: notificationKeys.emailDigest,
    queryFn: fetchEmailDigestPreferences,
  });
}

/** Saved per change, never optimistic (same rule as the channel cards). */
export function useUpdateEmailDigestPreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateEmailDigestPreferences,
    onSuccess: (preferences) => {
      queryClient.setQueryData(notificationKeys.emailDigest, preferences);
    },
  });
}

export function useEmailDigestDeliveries() {
  return useInfiniteQuery({
    queryKey: notificationKeys.emailDigestDeliveries,
    queryFn: ({ pageParam }) =>
      fetchEmailDigestDeliveries({ page: pageParam, pageSize: DELIVERY_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last?.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined,
  });
}

/** Like the channel test: the in-app row exists even when the provider fails. */
export function useSendEmailDigestTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sendEmailDigestTest,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...notificationKeys.all, 'deliveries'] });
      void queryClient.invalidateQueries({ queryKey: notificationKeys.bell });
    },
  });
}

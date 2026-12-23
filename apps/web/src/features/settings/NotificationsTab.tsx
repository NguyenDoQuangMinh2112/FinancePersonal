import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import {
  Bell,
  BellRing,
  CircleCheck,
  Mail,
  MessageCircle,
  Send,
  type LucideIcon,
} from 'lucide-react';
import {
  EXTERNAL_NOTIFICATION_TYPES,
  type ExternalNotificationType,
  type NotificationPreferenceChannel,
  type UpdateNotificationPreferencesInput,
} from '@finmate/contracts';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/features/auth/auth-context';
import { ConfirmDialog } from '@/features/goals/components/ConfirmDialog';
import {
  useNotificationPreferences,
  useSendTestNotification,
  useUpdateNotificationPreferences,
  useWebPushConfig,
  useWebPushSubscriptions,
  useZaloStatus,
} from '@/features/notifications/hooks';
import { EXTERNAL_TYPE_LABELS, PREFERENCE_CHANNEL } from '@/features/notifications/labels';
import {
  completeZaloLink,
  createWebPushSubscription,
  deleteWebPushSubscription,
  notificationKeys,
  startZaloLink,
  unlinkZalo,
} from '@/features/notifications/notifications-api';
import {
  getBrowserPushSubscription,
  getWebPushSupport,
  subscribeBrowserToPush,
} from '@/features/notifications/web-push';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { DeliveryHistoryCard } from './DeliveryHistoryCard';
import { EmailDigestCard } from './EmailDigestCard';
import { QuietHoursCard } from './QuietHoursCard';

// When each type is sent (notification-engine.service.ts: reminder time, 80%/100% budget,
// planned purchase date, 3 days before a goal deadline).
const NOTIFICATION_TYPE_HELP = (
  <>
    <span className="block">Sự kiện sắp tới: vào giờ nhắc bạn đặt cho từng sự kiện.</span>
    <span className="block">
      Ngân sách: khi một danh mục đã dùng 80% hạn mức tháng và khi vượt hạn mức.
    </span>
    <span className="block">Mua sắm đến hạn: vào ngày mua dự kiến của món đồ.</span>
    <span className="block">
      Mục tiêu đến hạn: khi hạn chót của mục tiêu năm hoặc quỹ tiết kiệm còn 3 ngày trở xuống.
    </span>
  </>
);

const CHANNEL_UNAVAILABLE = 'Kênh này hiện chưa khả dụng. Vui lòng thử lại sau.';
const SAVE_FAILED = 'Không thể lưu cài đặt thông báo. Vui lòng thử lại.';
const ZALO_LINK_FAILED = 'Không thể liên kết Zalo. Vui lòng thử lại.';

const CHANNEL_CARDS: ReadonlyArray<{
  pref: NotificationPreferenceChannel;
  label: string;
  Icon: LucideIcon;
}> = [
  { pref: 'webPush', label: 'Web Push', Icon: BellRing },
  { pref: 'email', label: 'Email', Icon: Mail },
  { pref: 'zalo', label: 'Zalo ZNS', Icon: MessageCircle },
];

const isCode = (error: unknown, code: string) => error instanceof ApiError && error.code === code;

/** The single channel a PATCH touches, so only that card's controls disable while it runs. */
function touchedChannel(
  input: UpdateNotificationPreferencesInput | undefined,
): NotificationPreferenceChannel | null {
  const keys = Object.keys(input?.channels ?? input?.types ?? {});
  return (keys[0] as NotificationPreferenceChannel | undefined) ?? null;
}

function CardHeader({
  id,
  Icon,
  title,
  badge,
  helper,
  helperId,
  action,
}: {
  id: string;
  Icon: LucideIcon;
  title: string;
  badge?: ReactNode;
  helper?: string | null;
  helperId?: string;
  action: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
          aria-hidden="true"
        >
          <Icon className="size-[18px]" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id={id}
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              {title}
            </h2>
            {badge}
          </div>
          {helper ? (
            <p id={helperId} className="text-[12px] leading-4 text-text-secondary">
              {helper}
            </p>
          ) : null}
        </div>
      </div>
      {action}
    </div>
  );
}

const cardClass = 'rounded-card border border-border bg-card p-4 shadow-card sm:p-6';
const subPanelClass = 'mt-4 rounded-inner border border-border p-3';

function TestSendButton({
  pref,
  disabledReason,
  onNotify,
}: {
  pref: NotificationPreferenceChannel;
  disabledReason: string | null;
  onNotify: (message: string) => void;
}) {
  const test = useSendTestNotification();
  const [feedback, setFeedback] = useState<{ message: string; banner: boolean } | null>(null);

  const send = () => {
    setFeedback(null);
    test.mutate(PREFERENCE_CHANNEL[pref], {
      onSuccess: () => onNotify('Đã gửi thông báo thử'),
      onError: (error) => {
        if (isCode(error, 'NOTIFICATION_PROVIDER_UNAVAILABLE'))
          setFeedback({
            banner: true,
            message: 'Không thể gửi thông báo thử. Vui lòng thử lại sau.',
          });
        else if (isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE'))
          setFeedback({ banner: false, message: 'Kênh này hiện chưa khả dụng.' });
        else if (isCode(error, 'RATE_LIMITED'))
          setFeedback({
            banner: false,
            message: 'Bạn thao tác quá nhanh — vui lòng thử lại sau ít phút.',
          });
        else
          setFeedback({
            banner: false,
            message: getApiErrorMessage(
              error,
              'Không thể gửi thông báo thử. Vui lòng thử lại sau.',
            ),
          });
      },
    });
  };

  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12px] text-text-secondary">
          {disabledReason ?? 'Gửi một thông báo thử để kiểm tra kênh này.'}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-start sm:self-auto"
          disabled={Boolean(disabledReason) || test.isPending}
          title={disabledReason ?? undefined}
          onClick={send}
        >
          <Send className="size-4" aria-hidden="true" />
          {test.isPending ? 'Đang gửi…' : 'Gửi thử'}
        </Button>
      </div>
      {feedback?.banner ? (
        <AlertBanner tone="danger" role="alert" className="mt-3">
          {feedback.message}
        </AlertBanner>
      ) : feedback ? (
        <p role="alert" className="mt-2 text-[12px] font-medium text-danger-text">
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}

/** Web Push: this browser's subscription. Permission is only requested from the button click. */
function WebPushSection({ available }: { available: boolean }) {
  const queryClient = useQueryClient();
  const [support] = useState(getWebPushSupport);
  const config = useWebPushConfig();
  const subscriptions = useWebPushSubscriptions(support === 'supported');
  const browserEndpoint = useQuery({
    queryKey: [...notificationKeys.webPushSubscriptions, 'this-browser'],
    queryFn: async () => (await getBrowserPushSubscription())?.endpoint ?? null,
    enabled: support === 'supported',
  });
  const [busy, setBusy] = useState<'requesting' | 'removing' | null>(null);
  const [message, setMessage] = useState<{ tone: 'warning' | 'danger'; text: string } | null>(null);

  const subscribedHere = Boolean(
    browserEndpoint.data &&
    subscriptions.data?.data.some((item) => item.endpoint === browserEndpoint.data),
  );
  const publicKey = config.data?.enabled ? config.data.publicKey : null;
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: notificationKeys.webPushSubscriptions });

  const enableHere = async () => {
    if (!publicKey) return;
    setMessage(null);
    setBusy('requesting');
    try {
      // First await in the click handler, so the browser still sees the user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setMessage({
          tone: 'warning',
          text: 'Quyền thông báo bị từ chối — hãy bật lại trong cài đặt trình duyệt.',
        });
        return;
      }
      const { subscription, input } = await subscribeBrowserToPush(publicKey);
      try {
        await createWebPushSubscription(input);
      } catch (error) {
        await subscription.unsubscribe().catch(() => undefined);
        throw error;
      }
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE')
          ? CHANNEL_UNAVAILABLE
          : getApiErrorMessage(
              error,
              'Không thể bật thông báo đẩy trên trình duyệt này. Vui lòng thử lại.',
            ),
      });
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const disableHere = async () => {
    setMessage(null);
    setBusy('removing');
    try {
      const subscription = await getBrowserPushSubscription();
      const stored = subscriptions.data?.data.find(
        (item) => item.endpoint === subscription?.endpoint,
      );
      if (stored) await deleteWebPushSubscription(stored.id);
      await subscription?.unsubscribe();
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: getApiErrorMessage(
          error,
          'Không thể tắt thông báo đẩy trên trình duyệt này. Vui lòng thử lại.',
        ),
      });
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const helper =
    support === 'insecure'
      ? 'Thông báo đẩy cần kết nối HTTPS.'
      : support === 'unsupported'
        ? 'Trình duyệt chưa hỗ trợ thông báo đẩy.'
        : null;

  return (
    <div className={subPanelClass}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p
          className={cn(
            'flex items-center gap-1.5 text-[12.5px] font-medium',
            subscribedHere ? 'text-success-text' : 'text-text-secondary',
          )}
        >
          {subscribedHere ? <CircleCheck className="size-4" aria-hidden="true" /> : null}
          {busy === 'requesting'
            ? 'Đang xin quyền thông báo…'
            : subscribedHere
              ? 'Đã bật trên trình duyệt này'
              : 'Chưa bật trên trình duyệt này'}
        </p>
        {subscribedHere ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start sm:self-auto"
            disabled={busy !== null}
            onClick={() => void disableHere()}
          >
            Tắt trên trình duyệt này
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start sm:self-auto"
            disabled={!available || !publicKey || support !== 'supported' || busy !== null}
            onClick={() => void enableHere()}
          >
            Bật trên trình duyệt này
          </Button>
        )}
      </div>
      {helper ? <p className="mt-1.5 text-[12px] text-text-secondary">{helper}</p> : null}
      {message ? (
        <p
          role="alert"
          className={cn(
            'mt-1.5 text-[12px] font-medium',
            message.tone === 'warning' ? 'text-warning-text' : 'text-danger-text',
          )}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

function zaloErrorMessage(error: unknown): string {
  if (isCode(error, 'NOTIFICATION_PROVIDER_UNAVAILABLE'))
    return 'Dịch vụ Zalo tạm thời không khả dụng. Vui lòng thử lại sau.';
  if (isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE')) return CHANNEL_UNAVAILABLE;
  if (isCode(error, 'RATE_LIMITED')) return getApiErrorMessage(error);
  return ZALO_LINK_FAILED;
}

/**
 * Zalo ZNS link state. The Zalo app's redirect URI is `/settings/notifications`
 * (aliased to this tab); it returns `?code=&state=`, completed here once.
 */
function ZaloSection({
  available,
  enabled,
  linked,
  onNotify,
}: {
  available: boolean;
  enabled: boolean;
  linked: boolean;
  onNotify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const status = useZaloStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const handledStateRef = useRef<string | null>(null);

  const refreshZalo = () => {
    void queryClient.invalidateQueries({ queryKey: notificationKeys.zalo });
    void queryClient.invalidateQueries({ queryKey: notificationKeys.preferences });
  };

  const start = useMutation({
    mutationFn: startZaloLink,
    onSuccess: ({ authorizeUrl }) => {
      if (!/^https?:\/\//i.test(authorizeUrl)) {
        setError(ZALO_LINK_FAILED);
        return;
      }
      setRedirecting(true);
      window.location.assign(authorizeUrl);
    },
    onError: (cause) => setError(zaloErrorMessage(cause)),
  });

  const complete = useMutation({
    // A redirect without `code` means the user cancelled on Zalo.
    mutationFn: ({ state, code }: { state: string; code: string | null }) =>
      code ? completeZaloLink({ state, code }) : Promise.reject(new Error('Zalo link cancelled')),
    onSuccess: () => {
      onNotify('Đã liên kết Zalo.');
      refreshZalo();
    },
    onError: (cause) => setError(zaloErrorMessage(cause)),
  });
  const completeLink = complete.mutate;

  const unlink = useMutation({
    mutationFn: unlinkZalo,
    onSuccess: () => {
      setConfirmUnlink(false);
      onNotify('Đã hủy liên kết Zalo.');
      refreshZalo();
    },
    onError: (cause) => {
      setConfirmUnlink(false);
      setError(getApiErrorMessage(cause, 'Không thể hủy liên kết Zalo. Vui lòng thử lại.'));
    },
  });

  const callbackState = searchParams.get('state');
  const callbackCode = searchParams.get('code');
  useEffect(() => {
    if (!callbackState || handledStateRef.current === callbackState) return;
    handledStateRef.current = callbackState;
    completeLink({ state: callbackState, code: callbackCode });
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('state');
        next.delete('code');
        next.delete('error');
        return next;
      },
      { replace: true },
    );
  }, [callbackState, callbackCode, completeLink, setSearchParams]);

  const linkedAt = status.data?.linkedAt;
  const linkedDetail = [
    status.data?.zaloDisplayName,
    linkedAt
      ? `Liên kết ngày ${new Date(linkedAt).toLocaleDateString('vi-VN', { timeZone: user?.timezone })}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={subPanelClass}>
      {error ? (
        <AlertBanner tone="danger" role="alert" className="mb-3">
          {error}
        </AlertBanner>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p
            className={cn(
              'flex items-center gap-1.5 text-[12.5px] font-medium',
              linked ? 'text-success-text' : 'text-text-secondary',
            )}
          >
            {linked ? <CircleCheck className="size-4" aria-hidden="true" /> : null}
            {complete.isPending
              ? 'Đang liên kết Zalo…'
              : linked
                ? 'Đã liên kết Zalo'
                : 'Chưa liên kết Zalo'}
          </p>
          {linked && linkedDetail ? (
            <p className="mt-0.5 text-[12px] text-text-secondary">{linkedDetail}</p>
          ) : null}
        </div>
        {linked ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start sm:self-auto"
            disabled={!available || unlink.isPending}
            onClick={() => {
              setError(null);
              setConfirmUnlink(true);
            }}
          >
            Hủy liên kết
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="self-start sm:self-auto"
            disabled={!available || start.isPending || redirecting || complete.isPending}
            onClick={() => {
              setError(null);
              start.mutate();
            }}
          >
            {start.isPending || redirecting ? 'Đang chuyển tới Zalo…' : 'Liên kết Zalo'}
          </Button>
        )}
      </div>
      {available && enabled && !linked ? (
        <p className="mt-1.5 text-[12px] text-warning-text">
          Bạn cần liên kết Zalo để nhận thông báo qua Zalo.
        </p>
      ) : null}
      {confirmUnlink ? (
        <ConfirmDialog
          title="Hủy liên kết Zalo?"
          description="FinMate sẽ ngừng gửi thông báo qua Zalo cho tới khi bạn liên kết lại."
          confirmLabel="Hủy liên kết"
          cancelLabel="Giữ liên kết"
          pending={unlink.isPending}
          onConfirm={() => unlink.mutate()}
          onCancel={() => setConfirmUnlink(false)}
        />
      ) : null}
    </div>
  );
}

interface NotificationsTabProps {
  onNotify: (message: string) => void;
}

/**
 * Settings → “Thông báo” (D21, docs/DESIGN_SYSTEM.md §9.15): in-app is always on;
 * external channels are opt-in, saved per change, never optimistically.
 */
export function NotificationsTab({ onNotify }: NotificationsTabProps) {
  const { user } = useAuth();
  const preferences = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const zalo = useZaloStatus();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [channelErrors, setChannelErrors] = useState<
    Partial<Record<NotificationPreferenceChannel, string>>
  >({});
  const pendingChannel = update.isPending ? touchedChannel(update.variables) : null;

  const save = (pref: NotificationPreferenceChannel, input: UpdateNotificationPreferencesInput) => {
    setSaveError(null);
    setChannelErrors(({ [pref]: _cleared, ...rest }) => rest);
    update.mutate(input, {
      onError: (error) => {
        if (isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE')) {
          setChannelErrors((current) => ({ ...current, [pref]: CHANNEL_UNAVAILABLE }));
          void preferences.refetch();
        } else {
          setSaveError(SAVE_FAILED);
        }
      },
    });
  };

  if (preferences.isPending) {
    return (
      <div className="space-y-5" aria-busy="true">
        <Skeleton className="h-24 rounded-card" />
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-48 rounded-card" />
      </div>
    );
  }
  if (preferences.isError || !preferences.data) {
    return (
      <DataLoadState
        error={getApiErrorMessage(preferences.error, 'Không thể tải cài đặt thông báo.')}
        onRetry={() => void preferences.refetch()}
      />
    );
  }

  const prefs = preferences.data;
  const zaloLinked = zalo.data?.linked ?? false;

  return (
    <div className="space-y-5">
      <AlertBanner tone="info" title="Thông báo trong FinMate">
        <p>
          Thông báo bên ngoài chỉ chứa nội dung chung và liên kết FinMate, không chứa số tiền hay
          chi tiết giao dịch.
        </p>
        <p className="mt-1">
          Thông báo trong ứng dụng luôn được lưu trước và không thể tắt. Các kênh bên ngoài mặc định
          tắt và chỉ gửi khi bạn bật.
        </p>
      </AlertBanner>

      {saveError ? (
        <AlertBanner tone="danger" role="alert">
          {saveError}
        </AlertBanner>
      ) : null}

      <section aria-labelledby="notifications-in-app-heading" className={cardClass}>
        <CardHeader
          id="notifications-in-app-heading"
          Icon={Bell}
          title="Trong ứng dụng"
          helper="Luôn bật — nguồn thông báo chính thức của FinMate."
          helperId="notifications-in-app-helper"
          action={
            <Switch
              checked
              disabled
              aria-label="Thông báo trong ứng dụng"
              aria-describedby="notifications-in-app-helper"
            />
          }
        />
      </section>

      {CHANNEL_CARDS.map(({ pref, label, Icon }) => {
        const { enabled, available } = prefs.channels[pref];
        const types = prefs.types[pref];
        const pending = pendingChannel === pref;
        const headingId = `notifications-${pref}-heading`;
        const helperId = `notifications-${pref}-helper`;
        const setTypes = (type: ExternalNotificationType, checked: boolean) => {
          const next = EXTERNAL_NOTIFICATION_TYPES.filter((item) =>
            item === type ? checked : types.includes(item),
          );
          save(pref, { types: { [pref]: next } });
        };
        const testBlocked = !enabled
          ? 'Bật kênh để gửi thử.'
          : pref === 'zalo' && !zaloLinked
            ? 'Liên kết Zalo để gửi thử.'
            : null;

        return (
          <section key={pref} aria-labelledby={headingId} className={cardClass}>
            <CardHeader
              id={headingId}
              Icon={Icon}
              title={label}
              badge={
                <span
                  className={cn(
                    'rounded-pill px-2 py-0.5 text-[10.5px] font-semibold',
                    available
                      ? 'bg-success-bg text-success-text'
                      : 'bg-warning-bg text-warning-text',
                  )}
                >
                  {available ? 'Khả dụng' : 'Chưa khả dụng'}
                </span>
              }
              helper={available ? null : 'Kênh này chưa được máy chủ bật.'}
              helperId={helperId}
              action={
                <Switch
                  checked={enabled}
                  disabled={!available || pending}
                  aria-label={`Gửi thông báo qua ${label}`}
                  aria-describedby={available ? undefined : helperId}
                  onCheckedChange={(next) => save(pref, { channels: { [pref]: next } })}
                />
              }
            />
            {channelErrors[pref] ? (
              <p role="alert" className="mt-2 text-[12px] font-medium text-danger-text">
                {channelErrors[pref]}
              </p>
            ) : null}

            <fieldset
              disabled={!enabled || !available || pending}
              aria-labelledby={`notifications-${pref}-types`}
              className="mt-4 min-w-0"
            >
              {/* A disabled fieldset leaves its first legend's controls enabled: the (i) still works. */}
              <legend className="text-[12.5px] font-semibold text-navy-950">
                <span id={`notifications-${pref}-types`}>Loại thông báo</span>{' '}
                <InfoTooltip label="Giải thích: Loại thông báo">
                  {NOTIFICATION_TYPE_HELP}
                </InfoTooltip>
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {EXTERNAL_NOTIFICATION_TYPES.map((type) => (
                  <label
                    key={type}
                    className={cn(
                      'flex min-h-9 items-center gap-2 text-[13px]',
                      enabled && available ? 'text-navy-900' : 'text-text-disabled',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={types.includes(type)}
                      onChange={(event) => setTypes(type, event.target.checked)}
                      className="size-4 shrink-0 accent-[var(--blue-500)]"
                    />
                    {EXTERNAL_TYPE_LABELS[type]}
                  </label>
                ))}
              </div>
              {!enabled ? (
                <p className="mt-2 text-[12px] text-text-secondary">
                  Bật kênh để chọn loại thông báo.
                </p>
              ) : types.length === 0 ? (
                <p className="mt-2 text-[12px] text-warning-text">
                  Chưa chọn loại thông báo nào — sẽ không có thông báo bên ngoài được gửi.
                </p>
              ) : null}
            </fieldset>

            {pref === 'webPush' ? <WebPushSection available={available} /> : null}
            {pref === 'email' ? (
              <div className={subPanelClass}>
                <p className="text-[12px] text-text-secondary">Gửi tới</p>
                <p className="mt-0.5 truncate text-[13px] font-semibold text-navy-950">
                  {user?.email}
                </p>
                <p className="mt-1 text-[12px] text-text-secondary">
                  Email được gửi tới địa chỉ tài khoản của bạn.
                </p>
              </div>
            ) : null}
            {pref === 'zalo' ? (
              <ZaloSection
                available={available}
                enabled={enabled}
                linked={zaloLinked}
                onNotify={onNotify}
              />
            ) : null}

            {available ? (
              <TestSendButton pref={pref} disabledReason={testBlocked} onNotify={onNotify} />
            ) : null}
          </section>
        );
      })}

      <EmailDigestCard onNotify={onNotify} />

      <QuietHoursCard
        key={`${prefs.quietHours.enabled}-${prefs.quietHours.start}-${prefs.quietHours.end}`}
        quietHours={prefs.quietHours}
        onNotify={onNotify}
      />

      <DeliveryHistoryCard />
    </div>
  );
}

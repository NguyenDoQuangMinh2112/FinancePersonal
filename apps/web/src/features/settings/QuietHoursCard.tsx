import { useState, type FormEvent } from 'react';
import { Moon } from 'lucide-react';
import type {
  NotificationPreferencesDto,
  UpdateNotificationPreferencesInput,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useUpdateNotificationPreferences } from '@/features/notifications/hooks';
import { getApiErrorMessage } from '@/lib/api-client';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "Asia/Ho_Chi_Minh (UTC+07:00)" for the quiet-hours helper. */
function timeZoneLabel(timeZone: string): string {
  try {
    const offset = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value;
    if (!offset) return timeZone;
    return `${timeZone} (${offset === 'GMT' ? 'UTC+00:00' : offset.replace('GMT', 'UTC')})`;
  } catch {
    return timeZone;
  }
}

interface QuietHoursCardProps {
  /** Server state; the parent remounts this card (via `key`) whenever it changes. */
  quietHours: NotificationPreferencesDto['quietHours'];
  onNotify: (message: string) => void;
}

/** "Giờ yên tĩnh" (D21): external deliveries are held inside the window, in-app ones never. */
export function QuietHoursCard({ quietHours, onNotify }: QuietHoursCardProps) {
  const update = useUpdateNotificationPreferences();
  const [enabled, setEnabled] = useState(quietHours.enabled);
  const [start, setStart] = useState(quietHours.start);
  const [end, setEnd] = useState(quietHours.end);
  const [saveError, setSaveError] = useState<string | null>(null);

  const dirty =
    enabled !== quietHours.enabled || start !== quietHours.start || end !== quietHours.end;
  const timesValid = TIME_PATTERN.test(start) && TIME_PATTERN.test(end);
  const timeError = !enabled
    ? null
    : !timesValid
      ? 'Vui lòng nhập giờ theo định dạng HH:mm.'
      : start === end
        ? 'Giờ bắt đầu và kết thúc không được trùng nhau.'
        : null;

  const save = (input: NonNullable<UpdateNotificationPreferencesInput['quietHours']>) => {
    setSaveError(null);
    update.mutate(
      { quietHours: input },
      {
        onSuccess: () => onNotify('Đã lưu giờ yên tĩnh.'),
        onError: (error) =>
          setSaveError(
            getApiErrorMessage(error, 'Không thể lưu cài đặt thông báo. Vui lòng thử lại.'),
          ),
      },
    );
  };

  const toggle = (next: boolean) => {
    setEnabled(next);
    // Turning quiet hours off saves right away; turning on waits for the times.
    if (!next && quietHours.enabled) save({ enabled: false });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (timeError || !dirty) return;
    save(enabled ? { enabled, start, end } : { enabled });
  };

  return (
    <section
      aria-labelledby="quiet-hours-heading"
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
    >
      <form noValidate onSubmit={submit}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
              aria-hidden="true"
            >
              <Moon className="size-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h2
                  id="quiet-hours-heading"
                  className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                >
                  Giờ yên tĩnh
                </h2>
                {/* Engine marks these deliveries SUPPRESSED_QUIET_HOURS (never re-sent); the digest only waits. */}
                <InfoTooltip label="Giải thích: Giờ yên tĩnh">
                  Nhắc nhở phát sinh trong khung giờ này vẫn hiện trong ứng dụng nhưng không được
                  gửi qua Web Push, Email hay Zalo, kể cả sau khi hết giờ. Riêng email báo cáo sẽ
                  được gửi sau khung giờ này. Múi giờ lấy theo thẻ Hồ sơ.
                </InfoTooltip>
              </div>
              <p id="quiet-hours-helper" className="text-[12px] leading-4 text-text-secondary">
                Thông báo bên ngoài sẽ không được gửi trong khung giờ này. Thông báo trong ứng dụng
                vẫn được lưu bình thường.
              </p>
            </div>
          </div>
          <Switch
            checked={enabled}
            disabled={update.isPending}
            aria-label="Bật giờ yên tĩnh"
            aria-describedby="quiet-hours-helper"
            onCheckedChange={toggle}
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="quiet-hours-start">Bắt đầu</Label>
            <Input
              id="quiet-hours-start"
              type="time"
              step={60}
              value={start}
              disabled={!enabled}
              onChange={(event) => setStart(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quiet-hours-end">Kết thúc</Label>
            <Input
              id="quiet-hours-end"
              type="time"
              step={60}
              value={end}
              disabled={!enabled}
              aria-invalid={timeError ? true : undefined}
              aria-describedby={timeError ? 'quiet-hours-error' : undefined}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
        </div>

        {timeError ? (
          <p
            id="quiet-hours-error"
            role="alert"
            className="mt-2 text-[12px] font-medium text-danger-text"
          >
            {timeError}
          </p>
        ) : enabled ? (
          <p className="mt-2 text-[12.5px] font-medium text-navy-900">
            {start > end
              ? `Từ ${start} đến ${end} (qua nửa đêm)`
              : `Từ ${start} đến ${end} trong cùng ngày`}
          </p>
        ) : null}
        <p className="mt-1 text-[12px] text-text-secondary">
          Múi giờ: {timeZoneLabel(quietHours.timezone)}
        </p>

        {saveError ? (
          <AlertBanner tone="danger" role="alert" className="mt-3">
            {saveError}
          </AlertBanner>
        ) : null}

        <div className="mt-4 flex justify-end">
          <Button type="submit" disabled={!dirty || Boolean(timeError) || update.isPending}>
            {update.isPending ? 'Đang lưu…' : 'Lưu giờ yên tĩnh'}
          </Button>
        </div>
      </form>
    </section>
  );
}

import { tr } from '@/lib/i18n';
import {
  ACCENT_COLORS,
  DEFAULT_APPEARANCE,
  type AccentColor,
  type AppearanceMode,
} from '@finmate/contracts';
import { Check, Monitor, Moon, RotateCcw, Sun, type LucideIcon } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { useAppearance } from '@/features/auth/use-appearance';
import { cn } from '@/lib/utils';

const MODE_OPTIONS: ReadonlyArray<{
  value: AppearanceMode;
  label: string;
  hint: string;
  icon: LucideIcon;
}> = [
  { value: 'light', label: tr('Sáng'), hint: tr('Nền sáng, chữ tối'), icon: Sun },
  { value: 'dark', label: tr('Tối'), hint: tr('Nền tối, chữ sáng'), icon: Moon },
  { value: 'system', label: tr('Hệ thống'), hint: tr('Đổi theo thiết bị'), icon: Monitor },
];

const ACCENT_LABELS: Record<AccentColor, string> = {
  blue: tr('Xanh dương'),
  indigo: tr('Xanh chàm'),
  teal: tr('Xanh ngọc'),
  plum: tr('Tím mận'),
  pink: tr('Hồng sen'),
  graphite: tr('Than chì'),
};

const OPTION_CLASS =
  'flex min-h-11 items-center gap-3 rounded-control border px-3 py-2.5 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring';

function optionTone(selected: boolean) {
  return selected ? 'border-primary bg-info-bg' : 'border-border hover:bg-surface-hover';
}

/** Settings → Giao diện: colour mode and accent, applied at once and saved per account. */
export function AppearanceTab() {
  const { appearance, setAppearance, save } = useAppearance();
  const isDefault =
    appearance.mode === DEFAULT_APPEARANCE.mode && appearance.accent === DEFAULT_APPEARANCE.accent;

  let status = '';
  if (save.isPending) status = tr('Đang lưu…');
  else if (save.isSuccess) status = tr('Đã lưu vào tài khoản.');

  return (
    <section
      aria-labelledby="settings-appearance-heading"
      className="max-w-3xl rounded-card border border-border bg-card p-4 sm:p-6"
    >
      <h2
        id="settings-appearance-heading"
        className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
      >
        {tr('Giao diện')}
      </h2>
      <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
        {tr('Áp dụng ngay khi bạn chọn và lưu theo tài khoản, nên giữ nguyên ở lần đăng nhập sau.')}
      </p>

      {save.isError ? (
        <div className="mt-4">
          <AlertBanner tone="danger" role="alert">
            {tr('Chưa lưu được vào tài khoản. Lựa chọn này có thể mất khi tải lại trang. ')}
            <button
              type="button"
              onClick={() => setAppearance(appearance)}
              className="min-h-11 font-semibold underline lg:min-h-0"
            >
              {tr('Thử lại')}
            </button>
          </AlertBanner>
        </div>
      ) : null}

      <fieldset className="mt-5">
        <legend className="text-[13px] font-semibold text-navy-950">{tr('Chế độ hiển thị')}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {MODE_OPTIONS.map(({ value, label, hint, icon: Icon }) => {
            const selected = appearance.mode === value;
            return (
              <label key={value} className={cn(OPTION_CLASS, optionTone(selected))}>
                <input
                  type="radio"
                  name="appearance-mode"
                  value={value}
                  checked={selected}
                  onChange={() => setAppearance({ ...appearance, mode: value })}
                  aria-label={label}
                  aria-describedby={`appearance-mode-${value}-hint`}
                  className="sr-only"
                />
                <Icon className="size-[18px] shrink-0 text-text-secondary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-5 text-navy-950">{label}</span>
                  <span
                    id={`appearance-mode-${value}-hint`}
                    className="block text-[12px] leading-4 text-text-secondary"
                  >
                    {hint}
                  </span>
                </span>
                {selected ? (
                  <Check className="size-4 shrink-0 text-info-text" aria-hidden="true" />
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-6" aria-describedby="appearance-accent-hint">
        <legend className="text-[13px] font-semibold text-navy-950">{tr('Màu chủ đạo')}</legend>
        <p
          id="appearance-accent-hint"
          className="mt-0.5 text-[12.5px] leading-5 text-text-secondary"
        >
          {tr(
            'Dùng cho nút, liên kết và mục đang chọn. Màu thu nhập, chi tiêu và cảnh báo không đổi.',
          )}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ACCENT_COLORS.map((accent) => {
            const selected = appearance.accent === accent;
            return (
              <label key={accent} className={cn(OPTION_CLASS, optionTone(selected))}>
                <input
                  type="radio"
                  name="appearance-accent"
                  value={accent}
                  checked={selected}
                  onChange={() => setAppearance({ ...appearance, accent })}
                  className="sr-only"
                />
                <span
                  data-accent={accent}
                  aria-hidden="true"
                  className="accent-swatch flex size-6 shrink-0 items-center justify-center rounded-full"
                >
                  {selected ? <Check className="size-4" /> : null}
                </span>
                <span className="min-w-0 text-sm font-medium leading-5 text-navy-950">
                  {ACCENT_LABELS[accent]}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="min-h-5 text-[12.5px] leading-5 text-text-secondary">
          {status}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={isDefault}
          onClick={() => setAppearance(DEFAULT_APPEARANCE)}
          className="w-full sm:w-auto"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          {tr('Đặt lại mặc định')}
        </Button>
      </div>
    </section>
  );
}

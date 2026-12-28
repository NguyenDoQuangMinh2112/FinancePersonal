import { DATE_LOCALE, tr } from '@/lib/i18n';
import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import {
  MEMORY_CATEGORIES,
  MEMORY_KEY_MAX_CHARS,
  MEMORY_VALUE_MAX_CHARS,
  type MemoryCategory,
  type MemoryDto,
  type MemoryListResponse,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Modal } from '@/features/goals/components/Modal';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';

const MEMORY_QUERY_KEY = ['ai-memories'] as const;

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  PREFERENCE: tr('Sở thích'),
  RULE: tr('Quy tắc'),
  GOAL_CONTEXT: tr('Mục tiêu'),
  HABIT: tr('Thói quen'),
};

/** How long to remember; `keep` is the end date of the memory being edited. */
type Expiry = 'never' | '7days' | '30days' | 'month' | 'keep';

interface MemoryForm {
  key: string;
  value: string;
  category: MemoryCategory;
  expiry: Expiry;
  currentExpiresAt: string | null;
}

const EMPTY_FORM: MemoryForm = {
  key: '',
  value: '',
  category: 'PREFERENCE',
  expiry: 'never',
  currentExpiresAt: null,
};

/** The midnight that ends the last day a memory is used. */
function expiresAtOf({ expiry, currentExpiresAt }: MemoryForm): string | null {
  const now = new Date();
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  switch (expiry) {
    case 'never':
      return null;
    case '7days':
      return new Date(year, month, day + 8).toISOString();
    case '30days':
      return new Date(year, month, day + 31).toISOString();
    case 'month':
      return new Date(year, month + 1, 1).toISOString();
    case 'keep':
      return currentExpiresAt;
  }
}

const dayFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
/** The last day it counts: an end at midnight belongs to the day before. */
const lastDay = (expiresAt: string) => dayFormatter.format(Date.parse(expiresAt) - 1);

/** What Milo remembers: view, add, edit and delete. Nothing here is written without a click. */
export function MemoryDialog({ onClose }: { onClose: () => void }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: MEMORY_QUERY_KEY });

  const memories = useQuery({
    queryKey: MEMORY_QUERY_KEY,
    queryFn: () => apiRequest<MemoryListResponse>('/ai/memories'),
  });
  const reset = () => {
    setForm(EMPTY_FORM);
    setEditing(false);
  };
  const save = useMutation({
    mutationFn: (memory: MemoryForm) => {
      const { key, value, category } = memory;
      const body = { key, value, category, expiresAt: expiresAtOf(memory) };
      return apiRequest<MemoryDto>('/ai/memories', { method: 'PUT', body });
    },
    onSuccess: () => {
      reset();
      return refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (memory: MemoryDto) =>
      apiRequest<void>(`/ai/memories/${memory.id}`, { method: 'DELETE' }),
    onSuccess: (_result, memory) => {
      if (editing && form.key === memory.key) reset();
      return refresh();
    },
  });

  const rows = memories.data?.data ?? [];
  const replaces = !editing && rows.some((memory) => memory.key === form.key.trim());
  const error = save.error ?? remove.error;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(form);
  };

  return (
    <Modal
      title={tr('Milo ghi nhớ')}
      description={tr('Chỉ lưu những gì bạn đồng ý; không dùng để train trên Cloudflare')}
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="text-[12px] leading-5 text-text-secondary">
          {tr(
            'Khi bạn nhắn, tối đa 8 mục liên quan được gửi kèm cho dịch vụ AI đang trả lời. Đừng lưu mật khẩu hay số thẻ.',
          )}
        </p>

        {memories.isPending ? (
          <Skeleton className="h-16 rounded-inner" />
        ) : memories.isError ? (
          <AlertBanner tone="danger" role="alert">
            {getApiErrorMessage(memories.error, tr('Không thể tải danh sách ghi nhớ.'))}
          </AlertBanner>
        ) : rows.length === 0 ? (
          <p className="text-[12px] text-text-secondary">
            {tr('Milo chưa ghi nhớ gì. Thêm bên dưới, hoặc nhắn “Nhớ giúp mình…”.')}
          </p>
        ) : (
          <ul
            className="max-h-60 divide-y divide-border overflow-y-auto border-y border-border"
            aria-label={tr('Các mục đã ghi nhớ')}
          >
            {rows.map((memory) => (
              <li key={memory.id} className="flex items-start gap-1 py-2">
                <div className="min-w-0 flex-1 break-words text-[12.5px]">
                  <p className="font-semibold text-navy-950">
                    {memory.key}{' '}
                    {memory.defaultAccountRule ? (
                      <span className="rounded-control bg-info-bg px-1.5 py-0.5 text-[11px] font-medium text-info-text">
                        {tr('Quy tắc mặc định')}
                      </span>
                    ) : (
                      <span className="font-normal text-text-secondary">
                        · {CATEGORY_LABELS[memory.category]}
                      </span>
                    )}
                  </p>
                  <p className="text-text-secondary">{memory.value}</p>
                  {memory.expiresAt ? (
                    <p className="text-[12px] text-text-secondary">
                      {tr('Nhớ đến hết {0}', lastDay(memory.expiresAt))}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={tr('Sửa ghi nhớ {0}', memory.key)}
                  onClick={() => {
                    setForm({
                      key: memory.key,
                      value: memory.value,
                      category: memory.category,
                      expiry: memory.expiresAt ? 'keep' : 'never',
                      currentExpiresAt: memory.expiresAt,
                    });
                    setEditing(true);
                  }}
                  className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={tr('Xoá ghi nhớ {0}', memory.key)}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(memory)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text disabled:opacity-50 lg:size-10"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-border pt-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
            <div className="space-y-1">
              <Label htmlFor={`${id}-key`}>{tr('Tên mục')}</Label>
              {/* The name identifies the memory, so an edit keeps it. */}
              <Input
                id={`${id}-key`}
                value={form.key}
                maxLength={MEMORY_KEY_MAX_CHARS}
                readOnly={editing}
                required
                placeholder={tr('Ví ăn uống mặc định')}
                onChange={(event) => setForm({ ...form, key: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-category`}>{tr('Loại')}</Label>
              <Select
                id={`${id}-category`}
                value={form.category}
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value as MemoryCategory })
                }
              >
                {MEMORY_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {CATEGORY_LABELS[category]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-value`}>{tr('Nội dung cần nhớ')}</Label>
            <Input
              id={`${id}-value`}
              value={form.value}
              maxLength={MEMORY_VALUE_MAX_CHARS}
              required
              placeholder={tr('Ăn uống thì trừ vào ví MoMo')}
              onChange={(event) => setForm({ ...form, value: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-expiry`}>{tr('Thời hạn')}</Label>
            <Select
              id={`${id}-expiry`}
              value={form.expiry}
              onChange={(event) => setForm({ ...form, expiry: event.target.value as Expiry })}
            >
              {form.currentExpiresAt ? (
                <option value="keep">
                  {tr('Giữ nguyên, đến hết {0}', lastDay(form.currentExpiresAt))}
                </option>
              ) : null}
              <option value="never">{tr('Không hết hạn')}</option>
              <option value="7days">{tr('7 ngày')}</option>
              <option value="30days">{tr('30 ngày')}</option>
              <option value="month">{tr('Cuối tháng')}</option>
            </Select>
          </div>
          {replaces ? (
            <p role="status" className="text-[12px] text-warning-text">
              {tr('Đã có mục cùng tên: lưu sẽ thay nội dung cũ.')}
            </p>
          ) : null}
          {error ? (
            <AlertBanner tone="danger" role="alert">
              {getApiErrorMessage(error)}
            </AlertBanner>
          ) : null}
          <div className="flex justify-end gap-2">
            {editing ? (
              <Button type="button" size="sm" variant="secondary" onClick={reset}>
                {tr('Bỏ sửa')}
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              disabled={save.isPending || !form.key.trim() || !form.value.trim()}
            >
              {save.isPending
                ? tr('Đang lưu...')
                : editing
                  ? tr('Lưu thay đổi')
                  : tr('Thêm ghi nhớ')}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

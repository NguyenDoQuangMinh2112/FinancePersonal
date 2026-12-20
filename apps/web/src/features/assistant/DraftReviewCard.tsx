import { CircleAlert, Info, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import {
  ACCOUNT_OPTIONS,
  categoriesForKind,
  type ActiveDraft,
  type DraftItem,
  type DraftType,
} from './types';

interface DraftReviewCardProps {
  draft: ActiveDraft;
  error: string | null;
  onUpdateItem: (id: string, patch: Partial<DraftItem>) => void;
  onRemoveItem: (id: string) => void;
  onChangeType: (id: string, type: DraftType) => void;
  onConfirm: () => void;
  onDiscard: () => void;
}

interface DraftItemCardProps {
  item: DraftItem;
  index: number;
  onUpdateItem: (id: string, patch: Partial<DraftItem>) => void;
  onRemoveItem: (id: string) => void;
  onChangeType: (id: string, type: DraftType) => void;
}

function DraftItemCard({
  item,
  index,
  onUpdateItem,
  onRemoveItem,
  onChangeType,
}: DraftItemCardProps) {
  const number = index + 1;
  const categories = categoriesForKind(item.type);

  return (
    <li className="rounded-[15px] border border-[#e7e4fb] bg-white p-3 shadow-[0_2px_8px_rgba(23,37,65,0.05)]">
      <div className="flex items-center justify-between gap-2">
        <div
          role="group"
          aria-label={`Loại khoản ${number}`}
          className="inline-flex rounded-pill bg-surface-subtle p-0.5"
        >
          {(
            [
              { type: 'EXPENSE', label: 'Chi' },
              { type: 'INCOME', label: 'Thu' },
            ] as const
          ).map((option) => (
            <button
              key={option.type}
              type="button"
              aria-pressed={item.type === option.type}
              onClick={() => onChangeType(item.id, option.type)}
              className={cn(
                'h-7 rounded-pill px-2.5 text-[11px] font-semibold transition-colors',
                item.type === option.type
                  ? 'bg-navy-950 text-white shadow-[0_2px_6px_rgba(23,37,65,0.22)]'
                  : 'text-text-secondary hover:text-navy-950',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {item.needsReview && (
            <span className="inline-flex items-center gap-1 rounded-pill bg-warning-bg px-2 py-0.5 text-[10px] font-semibold text-warning-text">
              <TriangleAlert className="size-3" aria-hidden="true" />
              Cần xem lại
            </span>
          )}
          <button
            type="button"
            onClick={() => onRemoveItem(item.id)}
            aria-label={`Xóa khoản ${number}: ${item.description}`}
            className="flex size-8 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 space-y-2">
        <Input
          aria-label={`Diễn giải khoản ${number}`}
          value={item.description}
          maxLength={120}
          onChange={(event) => onUpdateItem(item.id, { description: event.target.value })}
          placeholder="Diễn giải"
          className="h-9 rounded-[10px] text-[13px]"
        />

        <div className="grid grid-cols-2 gap-2">
          <MoneyInput
            aria-label={`Số tiền khoản ${number}`}
            value={item.amount > 0 ? String(item.amount) : ''}
            onValueChange={(digits) =>
              onUpdateItem(item.id, { amount: digits ? Number(digits) : 0 })
            }
            placeholder="0"
            className="h-9 rounded-[10px] text-[13px] font-semibold"
          />
          <input
            type="date"
            aria-label={`Ngày khoản ${number}`}
            value={item.transactionDate}
            onChange={(event) => onUpdateItem(item.id, { transactionDate: event.target.value })}
            className="h-9 w-full rounded-[10px] border border-input bg-card px-2.5 text-[12.5px] text-text-primary transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Select
            aria-label={`Danh mục khoản ${number}`}
            value={item.categoryId}
            onChange={(event) => onUpdateItem(item.id, { categoryId: event.target.value })}
            className="h-9 rounded-[10px] text-[12.5px]"
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label={`Tài khoản khoản ${number}`}
            value={item.accountId}
            onChange={(event) => onUpdateItem(item.id, { accountId: event.target.value })}
            className="h-9 rounded-[10px] text-[12.5px]"
          >
            {ACCOUNT_OPTIONS.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </Select>
        </div>

        {item.warnings.length > 0 && (
          <ul className="space-y-0.5 text-[11px] leading-4 text-warning-text">
            {item.warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-1">
                <Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/**
 * Review card for a PENDING assistant capture. Drafts are fully editable and
 * removable, but nothing is written to the preview ledger until the user
 * explicitly confirms — and only when every item is valid.
 */
export function DraftReviewCard({
  draft,
  error,
  onUpdateItem,
  onRemoveItem,
  onChangeType,
  onConfirm,
  onDiscard,
}: DraftReviewCardProps) {
  const total = draft.items.reduce((sum, item) => sum + item.amount, 0);

  return (
    <section
      aria-label="Bản nháp chờ xác nhận"
      className="rounded-[20px] border border-[#d9d3ff] bg-[#f7f5ff] p-3.5 shadow-[0_10px_28px_rgba(79,70,170,0.09)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-display text-[13.5px] font-bold leading-5 text-navy-950">
            Bản nháp chờ xác nhận
          </p>
          <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
            {draft.items.length} khoản · Tổng {formatVnd(total)} · Chưa ghi vào sổ
          </p>
        </div>
        <span className="rounded-pill bg-white px-2 py-0.5 text-[10px] font-semibold text-accent-purple ring-1 ring-[#d9d3ff]">
          Bản xem trước
        </span>
      </div>

      {draft.items.length === 0 ? (
        <p className="mt-3 rounded-[12px] border border-dashed border-[#cfc8fb] bg-white/70 px-3 py-3 text-[12px] leading-5 text-text-secondary">
          Không còn khoản nào trong bản nháp. Hãy hủy bản nháp và thử báo cáo lại nhé.
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {draft.items.map((item, index) => (
            <DraftItemCard
              key={item.id}
              item={item}
              index={index}
              onUpdateItem={onUpdateItem}
              onRemoveItem={onRemoveItem}
              onChangeType={onChangeType}
            />
          ))}
        </ul>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-1.5 rounded-[11px] bg-danger-bg px-3 py-2 text-[12px] leading-4 text-danger-text"
        >
          <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDiscard}
          className="h-10 rounded-[12px] px-3.5 text-[12.5px] font-semibold text-text-secondary hover:text-navy-950"
        >
          Hủy bản nháp
        </Button>
        <Button
          type="button"
          variant="brand"
          size="sm"
          onClick={onConfirm}
          disabled={draft.items.length === 0}
          className="h-10 rounded-[12px] px-4 text-[12.5px] font-bold"
        >
          Xác nhận ghi sổ ({draft.items.length})
        </Button>
      </div>

      <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-4 text-text-tertiary">
        <ShieldCheck className="mt-0.5 size-3 shrink-0 text-success" aria-hidden="true" />
        Chỉ sau khi bạn xác nhận, các khoản mới được lưu vào sổ xem trước trên trình duyệt này.
      </p>
    </section>
  );
}

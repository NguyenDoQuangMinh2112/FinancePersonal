import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { AiBudgetSuggestResponse } from '@finmate/contracts';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { Button } from '@/components/ui/button';
import { MoneyInput } from '@/components/ui/money-input';
import { Modal } from '@/features/goals/components/Modal';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { formatMoneyDisplay, moneyStringToDigits } from './monthly-budget-format';

export interface BudgetAiSuggestModalProps {
  open: boolean;
  year: number;
  month: number;
  /** Called with the user-edited items when they press "Áp dụng". */
  onApply: (items: Array<{ categoryId: string; amountDigits: string }>) => void;
  onClose: () => void;
}

interface Row {
  categoryId: string;
  categoryName: string;
  averageSpend: string;
  amountDigits: string;
  reason: string;
  checked: boolean;
}

/**
 * "✨ Milo gợi ý ngân sách" preview: deterministic suggested limits per
 * category, editable per row and deselectable. Nothing is saved until the user
 * presses "Áp dụng" (the caller then opens the normal budget form).
 */
export function BudgetAiSuggestModal({
  open,
  year,
  month,
  onApply,
  onClose,
}: BudgetAiSuggestModalProps) {
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [mood, setMood] = useState<AiBudgetSuggestResponse['miloMood']>('happy');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<AiBudgetSuggestResponse>('/budgets/ai-suggest', {
        method: 'POST',
        body: { month: monthKey },
      });
      setRows(
        result.items.map((item) => ({
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          averageSpend: item.averageSpend,
          amountDigits: moneyStringToDigits(item.suggestedAmount),
          reason: item.reason,
          checked: true,
        })),
      );
      setSummary(result.summary);
      setMood(result.miloMood);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Milo chưa gợi ý được ngân sách lúc này.'));
    } finally {
      setLoading(false);
    }
  };

  const apply = () => {
    if (!rows) return;
    const chosen = rows
      .filter((row) => row.checked && row.amountDigits.trim() !== '')
      .map((row) => ({ categoryId: row.categoryId, amountDigits: row.amountDigits }));
    if (chosen.length === 0) return;
    onApply(chosen);
    setRows(null);
    setSummary(null);
  };

  const close = () => {
    if (loading) return;
    setRows(null);
    setSummary(null);
    setError(null);
    onClose();
  };

  if (!open) return null;

  return (
    <Modal title="Milo gợi ý ngân sách" onClose={close}>
      <div className="space-y-3">
        <p className="text-[12.5px] leading-5 text-text-secondary">
          Milo tính mức chi trung bình 3 tháng gần đây cho từng danh mục rồi làm tròn đẹp. Bạn có
          thể sửa từng con số hoặc bỏ chọn danh mục trước khi bấm Áp dụng.
        </p>

        {loading ? <MiloLoader variant="chat" message="Milo đang tính gợi ý ngân sách..." /> : null}

        {error ? (
          <p role="alert" className="text-[12px] text-danger-text">
            {error}
          </p>
        ) : null}

        {rows && rows.length === 0 && !loading ? (
          <p className="text-[12.5px] text-text-secondary">
            Chưa có dữ liệu chi tiêu 3 tháng gần đây để gợi ý ngân sách. Hãy ghi vài giao dịch rồi
            thử lại nhé!
          </p>
        ) : null}

        {rows && rows.length > 0 && !loading ? (
          <>
            <div className="flex items-start gap-2 rounded-inner bg-[#FFF8EC] p-2.5">
              <MiloMascot mood={mood} size="sm" />
              <p className="text-[12px] leading-5 text-[#172541]">{summary}</p>
            </div>
            <ul className="space-y-2">
              {rows.map((row, index) => (
                <li
                  key={row.categoryId}
                  className={cn(
                    'rounded-inner border border-border p-2.5',
                    !row.checked && 'opacity-60',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${row.categoryName}`}
                      checked={row.checked}
                      onChange={(event) =>
                        setRows((current) =>
                          current
                            ? current.map((item, i) =>
                                i === index ? { ...item, checked: event.target.checked } : item,
                              )
                            : current,
                        )
                      }
                      className="size-4 shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-navy-950">
                      {row.categoryName}
                    </span>
                    <span className="shrink-0 text-[11px] text-text-secondary">
                      TB {formatMoneyDisplay(row.averageSpend)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <MoneyInput
                      aria-label={`Hạn mức ${row.categoryName}`}
                      value={row.amountDigits}
                      onValueChange={(digits) =>
                        setRows((current) =>
                          current
                            ? current.map((item, i) =>
                                i === index ? { ...item, amountDigits: digits } : item,
                              )
                            : current,
                        )
                      }
                      disabled={!row.checked}
                      className="h-9"
                    />
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-text-secondary">{row.reason}</p>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={close} disabled={loading}>
            Đóng
          </Button>
          {rows && rows.length > 0 ? (
            <Button
              type="button"
              onClick={apply}
              disabled={!rows.some((row) => row.checked && row.amountDigits.trim() !== '')}
            >
              Áp dụng
            </Button>
          ) : (
            <Button type="button" onClick={() => void run()} disabled={loading}>
              <Sparkles className="size-4" aria-hidden="true" />
              {loading ? 'Đang tính...' : 'Milo gợi ý ngân sách'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

import { tr } from '@/lib/i18n';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, Receipt, Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import { fetchTransactionList, transactionKeys } from '@/features/transactions/api';
import { formatDateDisplay, formatSignedTransactionAmount } from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { trapTabKey } from '@/lib/focus-trap';
import { cn } from '@/lib/utils';

const PAGES: ReadonlyArray<{ label: string; to: string; keywords?: string }> = [
  { label: 'Dashboard', to: '/dashboard', keywords: tr('tổng quan trang chủ') },
  { label: tr('Giao dịch'), to: '/transactions', keywords: tr('thu chi tiêu') },
  { label: tr('Ngân sách'), to: '/budgets' },
  { label: tr('Tài khoản'), to: '/accounts', keywords: tr('ví ngân hàng chuyển khoản') },
  { label: tr('Báo cáo'), to: '/reports' },
  { label: tr('Tổng quan tài chính'), to: '/financial', keywords: tr('tài sản dòng tiền') },
  { label: tr('Dự báo tài chính'), to: '/forecast' },
  { label: tr('Lịch & Sự kiện'), to: '/calendar', keywords: tr('ngày lễ') },
  { label: tr('Mua sắm'), to: '/shopping' },
  { label: tr('Mục tiêu năm'), to: '/goals' },
  { label: tr('Tiết kiệm'), to: '/savings', keywords: tr('quỹ') },
  { label: tr('Hoạt động gần đây'), to: '/activity', keywords: tr('lịch sử') },
  { label: tr('Trợ lý Milo'), to: '/assistant', keywords: tr('ai hỏi') },
  { label: tr('Cài đặt'), to: '/settings', keywords: tr('hồ sơ danh mục định kỳ') },
  {
    label: tr('Cài đặt thông báo'),
    to: '/settings?tab=notifications',
    keywords: 'zalo email push',
  },
];

/** Case- and diacritic-insensitive key ("Mua sắm" ↔ "mua sam"). */
function searchKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

interface SearchOption {
  id: string;
  label: string;
  detail?: string;
  to: string;
}

function SearchDialog({ onClose, onGo }: { onClose: () => void; onGo: (to: string) => void }) {
  const listId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const params = { page: 1, pageSize: 5, search: term };
  const results = useQuery({
    queryKey: transactionKeys.list(params),
    queryFn: () => fetchTransactionList(params),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  });

  const trimmed = query.trim();
  const key = searchKey(trimmed);
  const pageOptions: SearchOption[] = PAGES.filter(
    (page) => !key || searchKey(`${page.label} ${page.keywords ?? ''}`).includes(key),
  ).map((page) => ({ id: `page:${page.to}`, label: page.label, to: page.to }));
  const transactions = term.length >= 2 ? (results.data?.data ?? []) : [];
  const transactionOptions: SearchOption[] = transactions.map((transaction) => ({
    id: `transaction:${transaction.id}`,
    label: transaction.description || transaction.category.name,
    detail: `${formatSignedTransactionAmount(transaction.type, transaction.amount)} · ${formatDateDisplay(transaction.transactionDate)} · ${transaction.category.name}`,
    to: `/transactions/${transaction.id}`,
  }));
  const seeAll: SearchOption | null = trimmed
    ? {
        id: 'all',
        label: tr('Xem tất cả kết quả cho “{0}”', trimmed),
        to: `/transactions?q=${encodeURIComponent(trimmed)}`,
      }
    : null;
  const options = [...pageOptions, ...transactionOptions, ...(seeAll ? [seeAll] : [])];
  const active = activeIndex < options.length ? activeIndex : -1;
  const optionId = (index: number) => `${listId}-option-${index}`;

  let transactionStatus: string | null = null;
  if (trimmed.length === 1) transactionStatus = tr('Nhập ít nhất 2 ký tự để tìm giao dịch.');
  else if (term.length >= 2 && results.isError)
    transactionStatus = getApiErrorMessage(results.error, tr('Không thể tìm giao dịch.'));
  else if (term.length >= 2 && results.isPending) transactionStatus = tr('Đang tìm giao dịch…');
  else if (term.length >= 2 && transactionOptions.length === 0)
    transactionStatus = tr('Không tìm thấy giao dịch phù hợp.');

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(
        active === -1
          ? step === 1
            ? 0
            : options.length - 1
          : (active + step + options.length) % options.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = active >= 0 ? options[active] : seeAll;
      if (chosen) onGo(chosen.to);
    }
  };

  const renderOption = (option: SearchOption, index: number, Icon: typeof Search) => (
    <button
      type="button"
      key={option.id}
      id={optionId(index)}
      role="option"
      aria-selected={index === active}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={() => setActiveIndex(index)}
      onClick={() => onGo(option.to)}
      className={cn(
        'flex w-full cursor-pointer items-center gap-2.5 rounded-inner px-2.5 py-2 text-left',
        index === active ? 'bg-info-bg' : 'hover:bg-surface-subtle',
      )}
    >
      <Icon className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-navy-950">{option.label}</span>
        {option.detail ? (
          <span className="block truncate text-[11.5px] text-text-secondary">{option.detail}</span>
        ) : null}
      </span>
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-[var(--scrim)] p-3 pt-[10vh]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={tr('Tìm kiếm')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          trapTabKey(event, panelRef.current);
        }}
        className="enter-popover w-full max-w-xl overflow-hidden rounded-modal bg-card shadow-popover"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <Search className="size-[18px] shrink-0 text-text-tertiary" aria-hidden="true" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? optionId(active) : undefined}
            aria-label={tr('Tìm giao dịch hoặc trang')}
            placeholder={tr('Tìm giao dịch, trang…')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(-1);
            }}
            onKeyDown={handleInputKeyDown}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-navy-950 outline-none placeholder:text-text-tertiary"
          />
          <kbd className="rounded-checkbox border border-border px-1.5 py-0.5 text-[11px] font-semibold text-text-tertiary">
            Esc
          </kbd>
        </div>

        <div
          id={listId}
          role="listbox"
          aria-label={tr('Kết quả tìm kiếm')}
          className="max-h-[min(26rem,60vh)] overflow-y-auto p-2"
        >
          {pageOptions.length > 0 ? (
            <div role="group" aria-label={tr('Trang')}>
              <p
                aria-hidden="true"
                className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold text-text-tertiary"
              >
                {tr('Trang')}
              </p>
              {pageOptions.map((option, index) => renderOption(option, index, ArrowRight))}
            </div>
          ) : null}
          {trimmed ? (
            <div role="group" aria-label={tr('Giao dịch')}>
              <p
                aria-hidden="true"
                className="px-2.5 pb-1 pt-2 text-[11.5px] font-semibold text-text-tertiary"
              >
                {tr('Giao dịch')}
              </p>
              {transactionOptions.map((option, index) =>
                renderOption(option, pageOptions.length + index, Receipt),
              )}
              {transactionStatus ? (
                <p className="px-2.5 py-2 text-[12.5px] text-text-secondary">{transactionStatus}</p>
              ) : null}
              {seeAll ? renderOption(seeAll, options.length - 1, Search) : null}
            </div>
          ) : null}
        </div>
        <p className="sr-only" aria-live="polite">
          {term.length >= 2 && !results.isPending
            ? tr('{0} giao dịch phù hợp', transactionOptions.length)
            : ''}
        </p>
      </div>
    </div>
  );
}

/** Header search: button or Ctrl/⌘K opens a palette over pages and transactions. */
export function GlobalSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openerRef.current = document.activeElement;
        setOpen(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const close = () => {
    setOpen(false);
    if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
  };

  return (
    <>
      <button
        type="button"
        aria-label={tr('Tìm kiếm')}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        title={tr('Tìm kiếm (Ctrl K)')}
        onClick={(event) => {
          openerRef.current = event.currentTarget;
          setOpen(true);
        }}
        className="flex size-11 items-center justify-center rounded-control border border-border bg-card text-navy-900 transition-colors hover:bg-surface-hover sm:size-10"
      >
        <Search className="size-[18px]" aria-hidden="true" />
      </button>
      {open ? (
        <SearchDialog
          onClose={close}
          onGo={(to) => {
            setOpen(false);
            navigate(to);
          }}
        />
      ) : null}
    </>
  );
}

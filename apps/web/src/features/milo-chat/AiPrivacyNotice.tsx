import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Bookmark, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { MemoryDialog } from './MemoryDialog';

const STORAGE_KEY = 'finmate:ai-privacy-notice';

function readAcknowledged(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'acknowledged';
  } catch {
    return false;
  }
}

function PrivacyPoints() {
  return (
    <>
      <li>
        {tr(
          'Để trả lời, FinMate gửi cho dịch vụ AI bên thứ ba câu hỏi của bạn, vài tin nhắn gần nhất và dữ liệu liên quan: tên ví, danh mục, mô tả và số tiền giao dịch, số dư tổng hợp, các mục Ghi nhớ đã lưu.',
        )}
      </li>
      <li>
        {tr(
          'FinMate ưu tiên dịch vụ không lưu dữ liệu và không dùng dữ liệu để huấn luyện. Dịch vụ dự phòng có thể theo chính sách khác.',
        )}
      </li>
      <li>
        {tr(
          'Email tài khoản, mật khẩu và mã định danh nội bộ không được gửi. Milo chỉ tạo đề xuất cho đến khi bạn bấm Lưu.',
        )}
      </li>
      <li>
        {tr(
          'Khi bạn nhập bằng giọng nói, trình duyệt có thể gửi âm thanh tới dịch vụ nhận dạng của hãng trình duyệt.',
        )}
      </li>
    </>
  );
}

/** Shown above the chat until "Đã hiểu"; the choice is kept in this browser. */
export function AiPrivacyBanner() {
  const [acknowledged, setAcknowledged] = useState(readAcknowledged);
  const [expanded, setExpanded] = useState(false);
  if (acknowledged) return null;

  const acknowledge = () => {
    setAcknowledged(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, 'acknowledged');
    } catch {
      // Storage unavailable: the notice simply comes back next time.
    }
  };

  return (
    <section
      aria-labelledby="ai-privacy-banner-heading"
      className="flex shrink-0 flex-col gap-2 border-b border-border bg-surface-subtle px-4 py-3 md:flex-row md:items-end md:gap-4"
    >
      <div className="min-w-0 flex-1">
        <h2
          id="ai-privacy-banner-heading"
          className="flex items-center gap-2 text-[13px] font-semibold leading-5 text-navy-950"
        >
          <ShieldCheck className="size-4 shrink-0 text-info-text" aria-hidden="true" />
          {tr('Tin nhắn và dữ liệu liên quan được gửi cho dịch vụ AI')}
        </h2>
        <ul
          id="ai-privacy-banner-points"
          tabIndex={0}
          aria-labelledby="ai-privacy-banner-heading"
          className={cn(
            'mt-1 list-disc space-y-1 pl-10 text-[12.5px] leading-5 text-text-secondary marker:text-text-tertiary max-md:max-h-32 max-md:overflow-y-auto',
            !expanded && 'max-md:hidden',
          )}
        >
          <PrivacyPoints />
        </ul>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button type="button" size="sm" onClick={acknowledge} className="max-md:flex-1">
          {tr('Đã hiểu')}
        </Button>
        {/* On a phone the points start closed, so the chat keeps its height. */}
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={expanded}
          aria-controls="ai-privacy-banner-points"
          onClick={() => setExpanded((value) => !value)}
          className="flex-1 md:hidden"
        >
          {expanded ? tr('Thu gọn') : tr('Xem chi tiết')}
        </Button>
      </div>
    </section>
  );
}

/** The same points in Settings, with the way to what Milo remembers. */
export function AiPrivacyCard({ className }: { className?: string }) {
  const [memoryOpen, setMemoryOpen] = useState(false);

  return (
    <section
      aria-labelledby="settings-ai-privacy-heading"
      className={cn('rounded-card border border-border bg-card p-4 sm:p-6', className)}
    >
      <h2
        id="settings-ai-privacy-heading"
        className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
      >
        {tr('Quyền riêng tư AI')}
      </h2>
      <ul className="mt-2 max-w-[75ch] list-disc space-y-1.5 pl-5 text-[12.5px] leading-5 text-text-secondary marker:text-text-tertiary">
        <PrivacyPoints />
        <li>
          {tr(
            'Tên cuộc trò chuyện có thể do một dịch vụ khác đặt. Dịch vụ đó chỉ nhận tin nhắn của bạn sau khi đã ẩn số tiền, và có thể lưu tới 30 ngày.',
          )}
        </li>
      </ul>
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setMemoryOpen(true)}
        className="mt-4 w-full sm:w-auto"
      >
        <Bookmark className="size-4" aria-hidden="true" />
        {tr('Quản lý Ghi nhớ')}
      </Button>
      {memoryOpen ? <MemoryDialog onClose={() => setMemoryOpen(false)} /> : null}
    </section>
  );
}

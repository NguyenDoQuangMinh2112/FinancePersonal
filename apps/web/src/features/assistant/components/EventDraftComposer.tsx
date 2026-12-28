import { tr } from '@/lib/i18n';
import { useId, useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { AGENT_MAX_INPUT_CHARS, type AgentEventDraftDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { getApiErrorMessage } from '@/lib/api-client';
import { DRAFT_TEXTAREA_CLASS } from '../event-draft-form';
import { createEventDraft, EVENT_DRAFTS_KEY } from '../event-drafts-api';

const EXAMPLES = [
  'Sinh nhật mẹ 12/3 trước 1 tuần',
  'Thêm Tết Nguyên Đán 2027, nhắc trước 1 tuần',
  'Họp nhóm 20/12 lúc 9h trước 1 giờ',
];

interface EventDraftComposerProps {
  onCreated: (draft: AgentEventDraftDto) => void;
}

/** Event-mode composer (D20): free text → one PENDING draft; nothing is added to the calendar. */
export function EventDraftComposer({ onCreated }: EventDraftComposerProps) {
  const queryClient = useQueryClient();
  const textId = useId();
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = text.trim();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const draft = await createEventDraft(trimmed);
      void queryClient.invalidateQueries({ queryKey: EVENT_DRAFTS_KEY });
      onCreated(draft);
    } catch (submitError) {
      setError(getApiErrorMessage(submitError, tr('Không thể soạn bản nháp. Vui lòng thử lại.')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <FormField
        id={textId}
        label={tr('Mô tả sự kiện bạn muốn lên lịch')}
        hint={tr('Ghi rõ việc gì, ngày nào (giờ nếu có) và muốn được nhắc trước bao lâu.')}
      >
        {(field) => (
          <textarea
            {...field}
            value={text}
            onChange={(changeEvent) => setText(changeEvent.target.value)}
            rows={3}
            maxLength={AGENT_MAX_INPUT_CHARS}
            disabled={submitting}
            placeholder={tr('Ví dụ: nhắc sinh nhật mẹ 12/3 trước 1 tuần')}
            className={DRAFT_TEXTAREA_CLASS}
          />
        )}
      </FormField>
      <div role="group" aria-label={tr('Câu mẫu')} className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            disabled={submitting}
            onClick={() => setText(example)}
            className="min-h-11 rounded-control border border-border bg-card px-3 py-1.5 text-left text-[12.5px] text-navy-950 transition-colors hover:bg-surface-hover lg:min-h-10"
          >
            {example}
          </button>
        ))}
      </div>
      <p className="text-[12px] leading-4 text-text-secondary">
        {tr('Ngày lễ Việt Nam được tra từ danh mục ngày lễ, không do AI tự tính.')}
      </p>
      {error ? (
        <AlertBanner tone="danger" role="alert">
          {error}
        </AlertBanner>
      ) : null}
      <Button type="submit" disabled={!trimmed || submitting}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        {submitting ? tr('Đang soạn…') : tr('Soạn bản nháp')}
      </Button>
    </form>
  );
}

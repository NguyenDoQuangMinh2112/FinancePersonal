import { useId, useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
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
      setError(getApiErrorMessage(submitError, 'Không thể soạn bản nháp. Vui lòng thử lại.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <FormField
        id={textId}
        label="Mô tả sự kiện bạn muốn lên lịch"
        hint="Ghi rõ việc gì, ngày nào (giờ nếu có) và muốn được nhắc trước bao lâu."
      >
        {(field) => (
          <textarea
            {...field}
            value={text}
            onChange={(changeEvent) => setText(changeEvent.target.value)}
            rows={3}
            maxLength={AGENT_MAX_INPUT_CHARS}
            disabled={submitting}
            placeholder="Ví dụ: nhắc sinh nhật mẹ 12/3 trước 1 tuần"
            className={DRAFT_TEXTAREA_CLASS}
          />
        )}
      </FormField>
      <div role="group" aria-label="Câu mẫu" className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            disabled={submitting}
            onClick={() => setText(example)}
            className="rounded-pill border border-border bg-surface-subtle px-2.5 py-1 text-[11.5px] font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            {example}
          </button>
        ))}
      </div>
      <p className="text-[11.5px] leading-4 text-text-secondary">
        Ngày lễ Việt Nam được tra từ danh mục ngày lễ, không do AI tự tính.
      </p>
      {error ? (
        <AlertBanner tone="danger" role="alert">
          {error}
        </AlertBanner>
      ) : null}
      <Button type="submit" disabled={!trimmed || submitting}>
        <Sparkles className="size-4" aria-hidden="true" />
        {submitting ? 'Đang soạn…' : 'Soạn bản nháp'}
      </Button>
    </form>
  );
}
